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
use super::providers::get_external_provider;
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

fn sanitize_model_segment(model: &str, fallback: &str) -> String {
    let trimmed = model.trim();
    if trimmed.is_empty() {
        return fallback.to_string();
    }
    trimmed
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ':'))
        .collect()
}

fn openai_chat_endpoint(base_url: &str) -> String {
    let clean = base_url.trim().trim_end_matches('/');
    if clean.ends_with("/chat/completions") {
        clean.to_string()
    } else {
        format!("{clean}/chat/completions")
    }
}

async fn stream_gemini(
    base_url: &str,
    api_key: &str,
    model: &str,
    provider_label: &str,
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

    let model_id = sanitize_model_segment(model, "gemini-2.5-flash");
    let root = base_url.trim().trim_end_matches('/');
    let url = format!("{root}/models/{model_id}:streamGenerateContent?alt=sse");

    let resp = client
        .post(&url)
        .header("x-goog-api-key", api_key)
        .json(&serde_json::json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": contents,
        }))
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
        provider: provider_label.to_string(),
    });
    Ok(())
}

async fn call_gemini_once(
    base_url: &str,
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
    let model_id = sanitize_model_segment(model, "gemini-2.5-flash");
    let root = base_url.trim().trim_end_matches('/');
    let url = format!("{root}/models/{model_id}:generateContent");
    let resp = client
        .post(&url)
        .header("x-goog-api-key", api_key)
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

async fn stream_anthropic(
    base_url: &str,
    api_key: &str,
    model: &str,
    provider_label: &str,
    system_prompt: &str,
    messages: &[ChatMessageInput],
    temperature: f32,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;
    let root = base_url.trim().trim_end_matches('/');
    let url = if root.ends_with("/messages") {
        root.to_string()
    } else {
        format!("{root}/messages")
    };
    let msg_list: Vec<serde_json::Value> = messages
        .iter()
        .map(|m| {
            serde_json::json!({
                "role": if m.role == "assistant" { "assistant" } else { "user" },
                "content": m.content
            })
        })
        .collect();
    let resp = client
        .post(&url)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&serde_json::json!({
            "model": model.trim(),
            "max_tokens": 2048,
            "temperature": temperature,
            "system": system_prompt,
            "stream": true,
            "messages": msg_list,
        }))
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
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload) {
                if json["type"].as_str() == Some("content_block_delta") {
                    if let Some(text) = json["delta"]["text"].as_str() {
                        if !text.is_empty() {
                            let _ = on_event.send(AiStreamEvent::Delta {
                                delta: text.to_string(),
                            });
                        }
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

async fn call_anthropic_once(
    base_url: &str,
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
    let root = base_url.trim().trim_end_matches('/');
    let url = if root.ends_with("/messages") {
        root.to_string()
    } else {
        format!("{root}/messages")
    };
    let resp = client
        .post(&url)
        .header("x-api-key", api_key)
        .header("anthropic-version", "2023-06-01")
        .json(&serde_json::json!({
            "model": model.trim(),
            "max_tokens": 2048,
            "temperature": temperature,
            "system": system_prompt,
            "messages": [{ "role": "user", "content": user_msg }],
        }))
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {e}"))?;
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Anthropic HTTP {status}: {body}"));
    }
    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Anthropic JSON error: {e}"))?;
    json["content"][0]["text"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Anthropic returned an empty response.".to_string())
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
        call_gemini_once(
            "https://generativelanguage.googleapis.com/v1beta",
            &key,
            chosen_model,
            "Reply with OK.",
            "Ping",
            0.0,
        )
        .await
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

pub async fn test_external_provider(id: &str) -> LocalHealthResult {
    let started = Instant::now();
    let Some((provider, key)) = get_external_provider(id) else {
        return LocalHealthResult {
            healthy: false,
            latency_ms: 0,
            message: "Provider not found.".to_string(),
        };
    };

    let res = match provider.kind.as_str() {
        "gemini" => {
            let Some(k) = key.as_deref() else {
                return LocalHealthResult {
                    healthy: false,
                    latency_ms: 0,
                    message: format!("API key required for {}.", provider.name),
                };
            };
            call_gemini_once(&provider.base_url, k, &provider.model_id, "Reply with OK.", "Ping", 0.0).await
        }
        "anthropic" => {
            let Some(k) = key.as_deref() else {
                return LocalHealthResult {
                    healthy: false,
                    latency_ms: 0,
                    message: format!("API key required for {}.", provider.name),
                };
            };
            call_anthropic_once(&provider.base_url, k, &provider.model_id, "Reply with OK.", "Ping", 0.0).await
        }
        _ => {
            let endpoint = openai_chat_endpoint(&provider.base_url);
            call_openai_compat_once(
                &endpoint,
                key.as_deref(),
                &provider.model_id,
                "Reply with OK.",
                "Ping",
                0.0,
                false,
            )
            .await
        }
    };

    let elapsed = started.elapsed().as_millis() as u64;
    match res {
        Ok(_) => LocalHealthResult {
            healthy: true,
            latency_ms: elapsed,
            message: format!("Connected to {} ({})", provider.name, provider.model_id),
        },
        Err(e) => LocalHealthResult {
            healthy: false,
            latency_ms: elapsed,
            message: format!("{} connection failed: {e}", provider.name),
        },
    }
}

async fn ensure_local_server_ready(
    sidecar: &SidecarState,
    local_port: u16,
    desired_local_model: &str,
) -> Result<u16, String> {
    let status = get_local_status(sidecar, local_port);
    if !status.binary_installed || !status.model_installed {
        return Err(
            "LuminaFlow AI is not downloaded yet. Click Download LuminaFlow AI in Settings."
                .to_string(),
        );
    }
    let need_switch = status
        .active_model
        .as_deref()
        .map(|m| m != desired_local_model)
        .unwrap_or(true);
    if !status.server_running || need_switch {
        start_server(sidecar, local_port, Some(desired_local_model))?;
        let _ = wait_for_server_ready(status.port, 15_000).await;
    }
    Ok(status.port)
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
    _enable_local: bool,
    _enable_only_local: bool,
    local_port: u16,
    selected_provider: Option<&str>,
    selected_model: Option<&str>,
    on_event: &Channel<AiStreamEvent>,
) -> Result<String, String> {
    let manifest = load_manifest();
    let target = selected_provider
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or("luminaflow");

    // 1. User-added External API Provider (OpenAI-Compatible, Gemini, Anthropic)
    if let Some((ext, key)) = get_external_provider(target) {
        let result = match ext.kind.as_str() {
            "gemini" => match key.as_deref() {
                Some(k) => {
                    stream_gemini(
                        &ext.base_url,
                        k,
                        &ext.model_id,
                        &ext.name,
                        system_prompt,
                        &messages,
                        on_event,
                    )
                    .await
                }
                None => Err(format!("API key required for {}.", ext.name)),
            },
            "anthropic" => match key.as_deref() {
                Some(k) => {
                    stream_anthropic(
                        &ext.base_url,
                        k,
                        &ext.model_id,
                        &ext.name,
                        system_prompt,
                        &messages,
                        manifest.runtime.chat_temperature,
                        on_event,
                    )
                    .await
                }
                None => Err(format!("API key required for {}.", ext.name)),
            },
            _ => {
                let endpoint = openai_chat_endpoint(&ext.base_url);
                stream_openai_compat(
                    &endpoint,
                    key.as_deref(),
                    &ext.model_id,
                    build_openai_messages(system_prompt, &messages),
                    manifest.runtime.chat_temperature,
                    false,
                    &ext.name,
                    on_event,
                )
                .await
            }
        };

        return match result {
            Ok(()) => {
                state.breaker.record_success(target);
                Ok(ext.name)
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

    // 2. Legacy Cloud Provider ID fallback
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
            stream_gemini(
                "https://generativelanguage.googleapis.com/v1beta",
                &key,
                chosen_model,
                label,
                system_prompt,
                &messages,
                on_event,
            )
            .await
        } else {
            stream_openai_compat(
                endpoint,
                Some(&key),
                chosen_model,
                build_openai_messages(system_prompt, &messages),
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

    // 3. Built-in LuminaFlow AI or User-Imported Custom Local GGUF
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
        desired_local_model.trim_end_matches(".gguf").to_string()
    } else {
        manifest.brand_name.clone()
    };

    let port = match ensure_local_server_ready(&state.sidecar, local_port, &desired_local_model).await {
        Ok(p) => p,
        Err(msg) => {
            let _ = on_event.send(AiStreamEvent::Error {
                message: msg.clone(),
            });
            return Err(msg);
        }
    };

    let endpoint = format!("http://127.0.0.1:{port}/v1/chat/completions");
    let payload = build_openai_messages(system_prompt, &messages);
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
        Ok(()) => Ok(display_label),
        Err(err) => {
            let msg = format!("{display_label} is not ready yet ({err}).");
            let _ = on_event.send(AiStreamEvent::Error {
                message: msg.clone(),
            });
            Err(msg)
        }
    }
}

pub async fn run_inline_once(
    state: &State<'_, AiRouterState>,
    action: &str,
    text: &str,
    _enable_local: bool,
    _enable_only_local: bool,
    local_port: u16,
    selected_provider: Option<&str>,
    selected_model: Option<&str>,
) -> Result<(String, String), String> {
    let manifest = load_manifest();
    let (sys, user_msg) = build_inline_prompt(action, text);
    let is_structure_action = matches!(
        action,
        "structure"
            | "rewrite"
            | "structure_meeting"
            | "structure_study"
            | "structure_checklist"
            | "extract_todos"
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

    // 1. User-added External API Provider
    if let Some((ext, key)) = get_external_provider(target) {
        let raw = match ext.kind.as_str() {
            "gemini" => {
                let k = key
                    .as_deref()
                    .ok_or_else(|| format!("API key required for {}.", ext.name))?;
                call_gemini_once(&ext.base_url, k, &ext.model_id, sys, &user_msg, temp).await?
            }
            "anthropic" => {
                let k = key
                    .as_deref()
                    .ok_or_else(|| format!("API key required for {}.", ext.name))?;
                call_anthropic_once(&ext.base_url, k, &ext.model_id, sys, &user_msg, temp).await?
            }
            _ => {
                let endpoint = openai_chat_endpoint(&ext.base_url);
                call_openai_compat_once(
                    &endpoint,
                    key.as_deref(),
                    &ext.model_id,
                    sys,
                    &user_msg,
                    temp,
                    false,
                )
                .await?
            }
        };
        let final_text = if is_structure_action && action != "extract_todos" {
            guard_structured_output(text, &raw)
        } else {
            strip_think_tags(&raw)
        };
        return Ok((final_text, ext.name));
    }

    // 2. Legacy Cloud Provider fallback
    if let Some((label, endpoint, default_model)) = cloud_provider_meta(target) {
        let Some(key) = get_api_key(target) else {
            return Err(format!("No API key configured for {label}. Add it in Settings."));
        };
        let chosen_model = selected_model
            .map(|m| m.trim())
            .filter(|m| !m.is_empty())
            .unwrap_or(default_model);

        let raw = if target == "gemini" {
            call_gemini_once(
                "https://generativelanguage.googleapis.com/v1beta",
                &key,
                chosen_model,
                sys,
                &user_msg,
                temp,
            )
            .await?
        } else {
            call_openai_compat_once(endpoint, Some(&key), chosen_model, sys, &user_msg, temp, false)
                .await?
        };
        let final_text = if is_structure_action && action != "extract_todos" {
            guard_structured_output(text, &raw)
        } else {
            strip_think_tags(&raw)
        };
        return Ok((final_text, label.to_string()));
    }

    // 3. Built-in LuminaFlow AI or Custom Local GGUF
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
        desired_local_model.trim_end_matches(".gguf").to_string()
    } else {
        manifest.brand_name.clone()
    };

    let port = ensure_local_server_ready(&state.sidecar, local_port, &desired_local_model).await?;
    let url = format!("http://127.0.0.1:{port}/v1/chat/completions");
    let raw = call_openai_compat_once(&url, None, &desired_local_model, sys, &user_msg, temp, true)
        .await
        .map_err(|e| format!("{display_label} did not respond: {e}"))?;
    let final_text = if is_structure_action && action != "extract_todos" {
        guard_structured_output(text, &raw)
    } else {
        strip_think_tags(&raw)
    };
    Ok((final_text, display_label))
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
