use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{ipc::Channel, State};

use super::local_sidecar::{
    get_local_status, load_local_config, start_server, wait_for_server_ready, SidecarState,
};
use super::prompts::{build_inline_prompt, strip_think_tags, LUMINAFLOW_CORE_PROMPT};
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

    let url = format!(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse&key={api_key}"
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
        provider: "gemini".to_string(),
    });
    Ok(())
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
    on_event: &Channel<AiStreamEvent>,
) -> Result<String, String> {
    let last_user_text = messages
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| m.content.as_str())
        .unwrap_or("");
    let intent = classify_intent(last_user_text);

    let cfg = load_local_config();
    let effective_system_prompt = if cfg.system_prompt.trim().is_empty() {
        system_prompt
    } else {
        cfg.system_prompt.as_str()
    };

    // 1. Local-only or Local-first (when fast/enabled)
    if enable_only_local || (enable_local && intent == PromptIntent::Fast) {
        let status = get_local_status(&state.sidecar, local_port);
        if !status.server_running && status.binary_installed && status.model_installed {
            let _ = start_server(&state.sidecar, local_port, None);
            let _ = wait_for_server_ready(status.port, 15_000).await;
        }
        let endpoint = format!("http://127.0.0.1:{}/v1/chat/completions", status.port);
        let payload = build_openai_messages(effective_system_prompt, &messages);
        match stream_openai_compat(
            &endpoint,
            None,
            &cfg.active_model,
            payload,
            cfg.temperature,
            true,
            "local-qwen-3.5-0.8b",
            on_event,
        )
        .await
        {
            Ok(()) => return Ok("local-qwen-3.5-0.8b".to_string()),
            Err(err) if enable_only_local => {
                let _ = on_event.send(AiStreamEvent::Error {
                    message: err.clone(),
                });
                return Err(err);
            }
            Err(_) => {
                // Fall through to cloud providers in Hybrid mode
            }
        }
    }

    if enable_only_local {
        let msg = "Local-Only mode is enabled, but the local Qwen 3.5 0.8B server is not running.".to_string();
        let _ = on_event.send(AiStreamEvent::Error {
            message: msg.clone(),
        });
        return Err(msg);
    }

    // 2. Cloud Auto-Router with Circuit Breaker
    let cloud_order = ["gemini", "openrouter", "nvidia_nim", "grok"];
    for provider in cloud_order {
        if state.breaker.is_open(provider) {
            continue;
        }
        let Some(key) = get_api_key(provider) else {
            continue;
        };

        let result = match provider {
            "gemini" => stream_gemini(&key, effective_system_prompt, &messages, on_event).await,
            "openrouter" => {
                stream_openai_compat(
                    "https://openrouter.ai/api/v1/chat/completions",
                    Some(&key),
                    "google/gemini-2.5-flash",
                    build_openai_messages(effective_system_prompt, &messages),
                    cfg.temperature,
                    false,
                    "openrouter",
                    on_event,
                )
                .await
            }
            "nvidia_nim" => {
                stream_openai_compat(
                    "https://integrate.api.nvidia.com/v1/chat/completions",
                    Some(&key),
                    "meta/llama-3.1-70b-instruct",
                    build_openai_messages(effective_system_prompt, &messages),
                    cfg.temperature,
                    false,
                    "nvidia_nim",
                    on_event,
                )
                .await
            }
            "grok" => {
                stream_openai_compat(
                    "https://api.x.ai/v1/chat/completions",
                    Some(&key),
                    "grok-3-mini",
                    build_openai_messages(effective_system_prompt, &messages),
                    cfg.temperature,
                    false,
                    "grok",
                    on_event,
                )
                .await
            }
            _ => continue,
        };

        match result {
            Ok(()) => {
                state.breaker.record_success(provider);
                return Ok(provider.to_string());
            }
            Err(_) => {
                state.breaker.record_failure(provider);
            }
        }
    }

    // 3. Final fallback to Local Qwen if enabled
    if enable_local {
        let status = get_local_status(&state.sidecar, local_port);
        if status.binary_installed && status.model_installed {
            if !status.server_running {
                let _ = start_server(&state.sidecar, local_port, None);
                let _ = wait_for_server_ready(status.port, 15_000).await;
            }
            let endpoint = format!("http://127.0.0.1:{}/v1/chat/completions", status.port);
            if stream_openai_compat(
                &endpoint,
                None,
                &cfg.active_model,
                build_openai_messages(effective_system_prompt, &messages),
                cfg.temperature,
                true,
                "local-qwen-3.5-0.8b",
                on_event,
            )
            .await
            .is_ok()
            {
                return Ok("local-qwen-3.5-0.8b".to_string());
            }
        }
    }

    let msg = "No AI provider available. Configure an API key or install the offline LuminaFlow (Qwen 3.5 0.8B) model in Settings.".to_string();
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
) -> Result<(String, String), String> {
    let (sys, user_msg) = build_inline_prompt(action, text);
    let cfg = load_local_config();
    let status = get_local_status(&state.sidecar, local_port);

    if (enable_only_local || enable_local) && status.binary_installed && status.model_installed {
        if !status.server_running {
            let _ = start_server(&state.sidecar, local_port, None);
            let _ = wait_for_server_ready(status.port, 15_000).await;
        }
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(|e| format!("HTTP error: {e}"))?;
        let url = format!("http://127.0.0.1:{}/v1/chat/completions", status.port);
        let resp = client
            .post(&url)
            .json(&serde_json::json!({
                "model": cfg.active_model,
                "messages": build_openai_messages(sys, &[ChatMessageInput { role: "user".to_string(), content: user_msg.clone() }]),
                "stream": false,
                "temperature": cfg.temperature.min(0.4),
                "chat_template_kwargs": { "enable_thinking": false },
            }))
            .send()
            .await;

        if let Ok(r) = resp {
            if r.status().is_success() {
                if let Ok(json) = r.json::<serde_json::Value>().await {
                    if let Some(content) = json["choices"][0]["message"]["content"].as_str() {
                        return Ok((strip_think_tags(content), "local-qwen-3.5-0.8b".to_string()));
                    }
                }
            }
        }
        if enable_only_local {
            return Err("Local Qwen 3.5 0.8B server did not respond.".to_string());
        }
    }

    Err("No local or cloud AI model ready for inline action.".to_string())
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
