use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{ipc::Channel, State};

use super::local_sidecar::{
    get_local_status, load_local_config, load_manifest, start_server, wait_for_server_ready,
    LocalHealthResult, SidecarState,
};
use super::prompts::{
    build_inline_prompt, guard_structured_output, strip_think_tags, LUMINAFLOW_CORE_PROMPT,
};
use super::vault::get_api_key;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PromptIntent {
    Fast,
    Reasoning,
    Coding,
    General,
}

pub fn classify_intent(prompt: &str) -> PromptIntent {
    let lower = prompt.to_lowercase();
    if lower.contains("```")
        || lower.contains("rust")
        || lower.contains("typescript")
        || lower.contains("sql")
        || lower.contains("function")
        || lower.contains("bug")
        || lower.contains("refactor")
    {
        return PromptIntent::Coding;
    }
    if lower.contains("plan")
        || lower.contains("strategy")
        || lower.contains("analyze")
        || lower.contains("compare")
        || lower.contains("why")
    {
        return PromptIntent::Reasoning;
    }
    if prompt.len() < 120 {
        return PromptIntent::Fast;
    }
    PromptIntent::General
}

#[derive(Default)]
pub struct CircuitBreaker {
    failures: Mutex<HashMap<String, (u32, Instant)>>,
}

impl CircuitBreaker {
    pub fn is_open(&self, provider: &str) -> bool {
        let Ok(guard) = self.failures.lock() else {
            return false;
        };
        if let Some((count, last)) = guard.get(provider) {
            if *count >= 2 {
                let backoff = Duration::from_secs(15 * (*count as u64).min(8));
                return last.elapsed() < backoff;
            }
        }
        false
    }

    pub fn record_failure(&self, provider: &str) {
        if let Ok(mut guard) = self.failures.lock() {
            let entry = guard
                .entry(provider.to_string())
                .or_insert((0, Instant::now()));
            entry.0 = entry.0.saturating_add(1);
            entry.1 = Instant::now();
        }
    }

    pub fn record_success(&self, provider: &str) {
        if let Ok(mut guard) = self.failures.lock() {
            guard.remove(provider);
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessageInput {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum AiStreamEvent {
    Delta { delta: String },
    Done { provider: String },
    Error { message: String },
}

pub struct AiRouterState {
    pub sidecar: SidecarState,
    pub breaker: CircuitBreaker,
}

impl Default for AiRouterState {
    fn default() -> Self {
        Self {
            sidecar: SidecarState::default(),
            breaker: CircuitBreaker::default(),
        }
    }
}

async fn stream_openai_compat(
    endpoint: &str,
    api_key: Option<&str>,
    model: &str,
    messages: Vec<serde_json::Value>,
    temperature: f32,
    is_local: bool,
    provider_label: &str,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "temperature": temperature,
    });
    if is_local {
        body["chat_template_kwargs"] = serde_json::json!({ "enable_thinking": false });
    }

    let mut req = client.post(endpoint).json(&body);
    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("{provider_label} request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("{provider_label} HTTP {status}: {body}"));
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("{provider_label} stream error: {e}"))?;
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer.drain(..=pos);
            if !line.starts_with("data:") {
                continue;
            }
            let payload = line.trim_start_matches("data:").trim();
            if payload == "[DONE]" {
                let _ = on_event.send(AiStreamEvent::Done {
                    provider: provider_label.to_string(),
                });
                return Ok(());
            }
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload) {
                if let Some(delta) = json["choices"][0]["delta"]["content"].as_str() {
                    if !delta.is_empty() {
                        let _ = on_event.send(AiStreamEvent::Delta {
                            delta: delta.to_string(),
                        });
                    }
                }
            }
        }
    }

    let _ = on_event.send(AiStreamEvent::Done {
        provider: provider_label.to_string(),
    });
    Ok(())
}

async fn stream_gemini(
    api_key: &str,
    model: &str,
    system_prompt: &str,
    messages: &[ChatMessageInput],
    on_event: &Channel<AiStreamEvent>,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let contents: Vec<serde_json::Value> = messages
        .iter()
        .map(|m| {
            serde_json::json!({
                "role": if m.role == "assistant" { "model" } else { "user" },
                "parts": [{ "text": m.content }]
            })
        })
        .collect();

    let model_id = if model.trim().is_empty() {
        "gemini-2.5-flash"
    } else {
        model.trim()
    };
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model_id}:streamGenerateContent?alt=sse&key={api_key}"
    );

    let resp = client
        .post(&url)
        .json(&serde_json::json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": contents,
        }))
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Gemini HTTP {status}: {body}"));
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Gemini stream error: {e}"))?;
        buffer.push_str(&String::from_utf8_lossy(&bytes));

        while let Some(pos) = buffer.find('\n') {
            let line = buffer[..pos].trim().to_string();
            buffer.drain(..=pos);
            if !line.starts_with("data:") {
                continue;
            }
            let payload = line.trim_start_matches("data:").trim();
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload) {
                if let Some(text) = json["candidates"][0]["content"]["parts"][0]["text"].as_str() {
                    if !text.is_empty() {
                        let _ = on_event.send(AiStreamEvent::Delta {
                            delta: text.to_string(),
                        });
                    }
                }
            }
        }
    }

    let _ = on_event.send(AiStreamEvent::Done {
        provider: "Google Gemini".to_string(),
    });
    Ok(())
}

async fn call_gemini_once(
    api_key: &str,
    model: &str,
    system_prompt: &str,
    user_msg: &str,
    temperature: f32,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let model_id = if model.trim().is_empty() {
        "gemini-2.5-flash"
    } else {
        model.trim()
    };
    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
    );
    let resp = client
        .post(&url)
        .json(&serde_json::json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": [{ "role": "user", "parts": [{ "text": user_msg }] }],
            "generationConfig": { "temperature": temperature },
        }))
        .send()
        .await
        .map_err(|e| format!("Gemini request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Gemini HTTP {status}: {body}"));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Gemini JSON error: {e}"))?;
    json["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Gemini returned an empty response.".to_string())
}

async fn call_openai_compat_once(
    endpoint: &str,
    api_key: Option<&str>,
    model: &str,
    system_prompt: &str,
    user_msg: &str,
    temperature: f32,
    is_local: bool,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let mut body = serde_json::json!({
        "model": model,
        "messages": build_openai_messages(system_prompt, &[ChatMessageInput { role: "user".to_string(), content: user_msg.to_string() }]),
        "stream": false,
        "temperature": temperature,
    });
    if is_local {
        body["chat_template_kwargs"] = serde_json::json!({ "enable_thinking": false });
    }
    let mut req = client.post(endpoint).json(&body);
    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }
    let resp = req
        .send()
        .await
        .map_err(|e| format!("Request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let err_text = resp.text().await.unwrap_or_default();
        return Err(format!("HTTP {status}: {err_text}"));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("JSON parse error: {e}"))?;
    json["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Model returned an empty response.".to_string())
}

fn cloud_provider_meta(provider: &str) -> Option<(&'static str, &'static str, &'static str)> {
    match provider {
        "gemini" => Some(("Google Gemini", "", "gemini-2.5-flash")),
        "openrouter" => Some((
            "OpenRouter",
            "https://openrouter.ai/api/v1/chat/completions",
            "google/gemini-2.5-flash",
        )),
        "nvidia_nim" => Some((
            "NVIDIA NIM",
            "https://integrate.api.nvidia.com/v1/chat/completions",
            "meta/llama-3.1-70b-instruct",
        )),
        "grok" => Some((
            "xAI Grok",
            "https://api.x.ai/v1/chat/completions",
            "grok-3-mini",
        )),
        _ => None,
    }
}

pub async fn test_cloud_provider(provider: &str, model: Option<&str>) -> LocalHealthResult {
    let started = Instant::now();
    let Some((label, endpoint, default_model)) = cloud_provider_meta(provider) else {
        return LocalHealthResult {
            healthy: false,
            latency_ms: 0,
            message: format!("Unknown provider: {provider}"),
        };
    };
    let Some(key) = get_api_key(provider) else {
        return LocalHealthResult {
            healthy: false,
            latency_ms: 0,
            message: format!("No API key saved for {label}."),
        };
    };
    let chosen_model = model
        .map(|m| m.trim())
        .filter(|m| !m.is_empty())
        .unwrap_or(default_model);

    let res = if provider == "gemini" {
        call_gemini_once(&key, chosen_model, "Reply with OK.", "Ping", 0.0).await
    } else {
        call_openai_compat_once(endpoint, Some(&key), chosen_model, "Reply with OK.", "Ping", 0.0, false).await
    };

    let elapsed = started.elapsed().as_millis() as u64;
    match res {
        Ok(_) => LocalHealthResult {
            healthy: true,
            latency_ms: elapsed,
            message: format!("Connected to {label} ({chosen_model})"),
        },
        Err(e) => LocalHealthResult {
            healthy: false,
            latency_ms: elapsed,
            message: format!("{label} connection failed: {e}"),
        },
    }
}

pub fn build_openai_messages(
    system_prompt: &str,
    messages: &[ChatMessageInput],
) -> Vec<serde_json::Value> {
    let mut out = vec![serde_json::json!({
        "role": "system",
        "content": system_prompt
    })];
    for m in messages {
        out.push(serde_json::json!({
            "role": m.role,
            "content": m.content
        }));
    }
    out
}

pub async fn route_and_stream(
    state: &State<'_, AiRouterState>,
    system_prompt: &str,
    messages: Vec<ChatMessageInput>,
    enable_local: bool,
    enable_only_local: bool,
    local_port: u16,
    selected_provider: Option<&str>,
    selected_model: Option<&str>,
    on_event: &Channel<AiStreamEvent>,
) -> Result<String, String> {
    let manifest = load_manifest();
    let cfg = load_local_config();
    let effective_system_prompt = if cfg.system_prompt.trim().is_empty() {
        system_prompt
    } else {
        cfg.system_prompt.as_str()
    };

    let target = selected_provider
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("luminaflow");

    // 1. Explicit Cloud Provider selected by user (Gemini, OpenRouter, NVIDIA NIM, Grok)
    if let Some((label, endpoint, default_model)) = cloud_provider_meta(target) {
        let Some(key) = get_api_key(target) else {
            let msg = format!("No API key configured for {label}. Add it in Settings.");
            let _ = on_event.send(AiStreamEvent::Error {
                message: msg.clone(),
            });
            return Err(msg);
        };
        let chosen_model = selected_model
            .map(|m| m.trim())
            .filter(|m| !m.is_empty())
            .unwrap_or(default_model);

        let result = if target == "gemini" {
            stream_gemini(&key, chosen_model, effective_system_prompt, &messages, on_event).await
        } else {
            stream_openai_compat(
                endpoint,
                Some(&key),
                chosen_model,
                build_openai_messages(effective_system_prompt, &messages),
                manifest.runtime.chat_temperature,
                false,
                label,
                on_event,
            )
            .await
        };

        return match result {
            Ok(()) => {
                state.breaker.record_success(target);
                Ok(label.to_string())
            }
            Err(err) => {
                state.breaker.record_failure(target);
                let _ = on_event.send(AiStreamEvent::Error {
                    message: err.clone(),
                });
                Err(err)
            }
        };
    }

    // 2. Built-in LuminaFlow AI or User-Imported Custom Local GGUF
    let desired_local_model = if target == "local_custom" {
        selected_model
            .map(|m| m.trim().to_string())
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| cfg.active_model.clone())
    } else {
        manifest.model_filename.clone()
    };
    let display_label = if target == "local_custom" {
        desired_local_model
            .trim_end_matches(".gguf")
            .to_string()
    } else {
        manifest.brand_name.clone()
    };

    if enable_local || enable_only_local || target == "luminaflow" || target == "local_custom" {
        let status = get_local_status(&state.sidecar, local_port);
        let need_switch = status
            .active_model
            .as_deref()
            .map(|m| m != desired_local_model)
            .unwrap_or(true);
        if (!status.server_running || need_switch)
            && status.binary_installed
            && status.model_installed
        {
            let _ = start_server(&state.sidecar, local_port, Some(&desired_local_model));
            let _ = wait_for_server_ready(status.port, 15_000).await;
        }
        let endpoint = format!("http://127.0.0.1:{}/v1/chat/completions", status.port);
        let payload = build_openai_messages(effective_system_prompt, &messages);
        match stream_openai_compat(
            &endpoint,
            None,
            &desired_local_model,
            payload,
            manifest.runtime.chat_temperature,
            true,
            &display_label,
            on_event,
        )
        .await
        {
            Ok(()) => return Ok(display_label),
            Err(err) => {
                let msg = format!("{display_label} is not ready yet. Download or start it in Settings ({err}).");
                let _ = on_event.send(AiStreamEvent::Error {
                    message: msg.clone(),
                });
                return Err(msg);
            }
        }
    }

    let msg = "No AI model selected. Download LuminaFlow AI or add an API key in Settings.".to_string();
    let _ = on_event.send(AiStreamEvent::Error {
        message: msg.clone(),
    });
    Err(msg)
}

pub async fn run_inline_once(
    state: &State<'_, AiRouterState>,
    action: &str,
    text: &str,
    enable_local: bool,
    enable_only_local: bool,
    local_port: u16,
    selected_provider: Option<&str>,
    selected_model: Option<&str>,
) -> Result<(String, String), String> {
    let manifest = load_manifest();
    let (sys, user_msg) = build_inline_prompt(action, text);
    let is_structure_action = matches!(
        action,
        "structure" | "rewrite" | "structure_meeting" | "structure_study" | "structure_checklist"
    );
    let temp = if is_structure_action {
        manifest.runtime.structure_temperature
    } else {
        manifest.runtime.chat_temperature
    };

    let target = selected_provider
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("luminaflow");

    // 1. Explicit Cloud Provider
    if let Some((label, endpoint, default_model)) = cloud_provider_meta(target) {
        let Some(key) = get_api_key(target) else {
            return Err(format!("No API key configured for {label}. Add it in Settings."));
        };
        let chosen_model = selected_model
            .map(|m| m.trim())
            .filter(|m| !m.is_empty())
            .unwrap_or(default_model);

        let raw = if target == "gemini" {
            call_gemini_once(&key, chosen_model, sys, &user_msg, temp).await?
        } else {
            call_openai_compat_once(endpoint, Some(&key), chosen_model, sys, &user_msg, temp, false)
                .await?
        };
        let final_text = if is_structure_action {
            guard_structured_output(text, &raw)
        } else {
            strip_think_tags(&raw)
        };
        return Ok((final_text, label.to_string()));
    }

    // 2. Built-in LuminaFlow AI or Custom Local GGUF
    let cfg = load_local_config();
    let desired_local_model = if target == "local_custom" {
        selected_model
            .map(|m| m.trim().to_string())
            .filter(|m| !m.is_empty())
            .unwrap_or_else(|| cfg.active_model.clone())
    } else {
        manifest.model_filename.clone()
    };
    let display_label = if target == "local_custom" {
        desired_local_model
            .trim_end_matches(".gguf")
            .to_string()
    } else {
        manifest.brand_name.clone()
    };

    let status = get_local_status(&state.sidecar, local_port);
    if (enable_only_local || enable_local || target == "luminaflow" || target == "local_custom")
        && status.binary_installed
        && status.model_installed
    {
        let need_switch = status
            .active_model
            .as_deref()
            .map(|m| m != desired_local_model)
            .unwrap_or(true);
        if !status.server_running || need_switch {
            let _ = start_server(&state.sidecar, local_port, Some(&desired_local_model));
            let _ = wait_for_server_ready(status.port, 15_000).await;
        }
        let url = format!("http://127.0.0.1:{}/v1/chat/completions", status.port);
        let raw = call_openai_compat_once(&url, None, &desired_local_model, sys, &user_msg, temp, true)
            .await
            .map_err(|e| format!("{display_label} did not respond: {e}"))?;
        let final_text = if is_structure_action {
            guard_structured_output(text, &raw)
        } else {
            strip_think_tags(&raw)
        };
        return Ok((final_text, display_label));
    }

    Err("LuminaFlow AI is not downloaded yet. Click Download LuminaFlow AI in Settings.".to_string())
}

pub fn default_system_prompt() -> &'static str {
    LUMINAFLOW_CORE_PROMPT
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn intent_classifier_routes_coding_reasoning_and_fast() {
        assert_eq!(classify_intent("Fix this Rust bug"), PromptIntent::Coding);
        assert_eq!(
            classify_intent("Help me plan my weekly strategy"),
            PromptIntent::Reasoning
        );
        assert_eq!(classify_intent("Hi LuminaFlow!"), PromptIntent::Fast);
    }

    #[test]
    fn circuit_breaker_opens_after_repeated_failures() {
        let cb = CircuitBreaker::default();
        assert!(!cb.is_open("gemini"));
        cb.record_failure("gemini");
        assert!(!cb.is_open("gemini"));
        cb.record_failure("gemini");
        assert!(cb.is_open("gemini"));
        cb.record_success("gemini");
        assert!(!cb.is_open("gemini"));
    }
}
