use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{ipc::Channel, State};
use tokio::sync::Notify;

use super::local_sidecar::{
    effective_context_size, ensure_local_server_running, load_local_config, load_manifest,
    LocalHealthResult, SidecarState,
};
use super::prompts::{
    build_cloud_inline_prompt, build_inline_prompt, chunk_note_for_budget,
    extract_chat_structuring_note, guard_structured_output, is_json_structuring_action,
    strip_think_tags, structured_json_to_markdown, synthesize_missing_workspace_action,
    LUMINAFLOW_CORE_PROMPT,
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
    pub http: reqwest::Client,
    pub task_lock: Arc<tokio::sync::Mutex<()>>,
    pub cancel_flag: Arc<AtomicBool>,
    pub cancel_notify: Arc<Notify>,
}

impl Default for AiRouterState {
    fn default() -> Self {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(90))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self {
            sidecar: SidecarState::default(),
            breaker: CircuitBreaker::default(),
            http,
            task_lock: Arc::new(tokio::sync::Mutex::new(())),
            cancel_flag: Arc::new(AtomicBool::new(false)),
            cancel_notify: Arc::new(Notify::new()),
        }
    }
}

impl AiRouterState {
    pub fn cancel_active_task(&self) -> bool {
        if self.task_lock.try_lock().is_err() {
            self.cancel_flag.store(true, Ordering::SeqCst);
            self.cancel_notify.notify_waiters();
            true
        } else {
            false
        }
    }
}

fn build_temp_http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))
}

fn truncate_to_char_budget(text: &str, max_chars: usize) -> String {
    if text.len() <= max_chars {
        return text.to_string();
    }
    let marker = "\n...[trimmed to fit local memory]";
    let keep = max_chars.saturating_sub(marker.len());
    let mut end = keep.min(text.len());
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}{}", text[..end].trim_end(), marker)
}

/// Trims older conversation turns using a ~3 chars/token budget so local requests
/// never exceed `ctx_tokens` while always preserving the system prompt and latest user message.
pub fn trim_messages_to_budget(
    system_prompt: &str,
    messages: &[ChatMessageInput],
    ctx_tokens: u32,
    reserve_output_tokens: u32,
) -> Vec<ChatMessageInput> {
    if messages.is_empty() {
        return Vec::new();
    }
    let safe_input_tokens = ctx_tokens
        .saturating_sub(reserve_output_tokens)
        .saturating_sub(64)
        .max(256);
    let total_budget_chars = (safe_input_tokens as usize).saturating_mul(3);
    let mut remaining = total_budget_chars.saturating_sub(system_prompt.len() + 32);

    let last = messages.last().unwrap();
    let newest = ChatMessageInput {
        role: last.role.clone(),
        content: truncate_to_char_budget(&last.content, remaining.max(240)),
    };
    remaining = remaining.saturating_sub(newest.content.len() + 24);

    let mut kept_rev: Vec<ChatMessageInput> = vec![newest];
    for msg in messages[..messages.len() - 1].iter().rev() {
        let cost = msg.content.len() + 24;
        if cost > remaining {
            break;
        }
        remaining -= cost;
        kept_rev.push(msg.clone());
    }
    kept_rev.reverse();
    kept_rev
}

async fn send_cancellable(
    req: reqwest::RequestBuilder,
    cancel_flag: &AtomicBool,
    cancel_notify: &Notify,
    provider_label: &str,
) -> Result<Option<reqwest::Response>, String> {
    if cancel_flag.load(Ordering::SeqCst) {
        return Ok(None);
    }
    tokio::select! {
        biased;
        _ = cancel_notify.notified() => Ok(None),
        res = req.send() => {
            let resp = res.map_err(|e| format!("{provider_label} request failed: {e}"))?;
            Ok(Some(resp))
        }
    }
}

async fn stream_sse_response<F>(
    resp: reqwest::Response,
    provider_label: &str,
    cancel_flag: &AtomicBool,
    cancel_notify: &Notify,
    on_event: &Channel<AiStreamEvent>,
    mut extract_delta: F,
) -> Result<(String, bool), String>
where
    F: FnMut(&serde_json::Value) -> Option<String>,
{
    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("{provider_label} HTTP {status}: {body}"));
    }

    let mut stream = resp.bytes_stream();
    let mut buffer = String::new();
    let mut accumulated = String::new();
    let mut cancelled = false;

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        let next_chunk = tokio::select! {
            biased;
            _ = cancel_notify.notified() => {
                cancelled = true;
                break;
            }
            chunk = stream.next() => chunk,
        };
        let Some(chunk) = next_chunk else {
            break;
        };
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
                return Ok((accumulated, cancelled));
            }
            if let Ok(json) = serde_json::from_str::<serde_json::Value>(payload) {
                if let Some(delta) = extract_delta(&json) {
                    if !delta.is_empty() {
                        accumulated.push_str(&delta);
                        let _ = on_event.send(AiStreamEvent::Delta { delta });
                    }
                }
            }
        }
    }

    Ok((accumulated, cancelled))
}

async fn stream_openai_compat(
    client: &reqwest::Client,
    endpoint: &str,
    api_key: Option<&str>,
    model: &str,
    messages: Vec<serde_json::Value>,
    temperature: f32,
    max_tokens: Option<u32>,
    is_local: bool,
    provider_label: &str,
    cancel_flag: &AtomicBool,
    cancel_notify: &Notify,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(String, bool), String> {
    let mut body = serde_json::json!({
        "model": model,
        "messages": messages,
        "stream": true,
        "temperature": temperature,
    });
    if let Some(max_tok) = max_tokens {
        body["max_tokens"] = serde_json::json!(max_tok);
    }
    if is_local {
        body["repeat_penalty"] = serde_json::json!(1.12);
        body["chat_template_kwargs"] = serde_json::json!({ "enable_thinking": false });
    }

    let mut req = client.post(endpoint).json(&body);
    if let Some(key) = api_key {
        req = req.bearer_auth(key);
    }

    let Some(resp) = send_cancellable(req, cancel_flag, cancel_notify, provider_label).await? else {
        return Ok((String::new(), true));
    };

    stream_sse_response(
        resp,
        provider_label,
        cancel_flag,
        cancel_notify,
        on_event,
        |json| {
            json["choices"][0]["delta"]["content"]
                .as_str()
                .map(|s| s.to_string())
        },
    )
    .await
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
    client: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    provider_label: &str,
    system_prompt: &str,
    messages: &[ChatMessageInput],
    cancel_flag: &AtomicBool,
    cancel_notify: &Notify,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(String, bool), String> {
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

    let req = client
        .post(&url)
        .header("x-goog-api-key", api_key)
        .json(&serde_json::json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": contents,
        }));

    let Some(resp) = send_cancellable(req, cancel_flag, cancel_notify, provider_label).await? else {
        return Ok((String::new(), true));
    };

    stream_sse_response(
        resp,
        provider_label,
        cancel_flag,
        cancel_notify,
        on_event,
        |json| {
            json["candidates"][0]["content"]["parts"][0]["text"]
                .as_str()
                .map(|s| s.to_string())
        },
    )
    .await
}

async fn call_gemini_once(
    client: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    system_prompt: &str,
    user_msg: &str,
    temperature: f32,
) -> Result<String, String> {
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
    client: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    provider_label: &str,
    system_prompt: &str,
    messages: &[ChatMessageInput],
    temperature: f32,
    cancel_flag: &AtomicBool,
    cancel_notify: &Notify,
    on_event: &Channel<AiStreamEvent>,
) -> Result<(String, bool), String> {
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
    let req = client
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
        }));

    let Some(resp) = send_cancellable(req, cancel_flag, cancel_notify, provider_label).await? else {
        return Ok((String::new(), true));
    };

    stream_sse_response(
        resp,
        provider_label,
        cancel_flag,
        cancel_notify,
        on_event,
        |json| {
            if json["type"].as_str() == Some("content_block_delta") {
                json["delta"]["text"].as_str().map(|s| s.to_string())
            } else {
                None
            }
        },
    )
    .await
}

async fn call_anthropic_once(
    client: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    system_prompt: &str,
    user_msg: &str,
    temperature: f32,
) -> Result<String, String> {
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
    client: &reqwest::Client,
    endpoint: &str,
    api_key: Option<&str>,
    model: &str,
    system_prompt: &str,
    user_msg: &str,
    temperature: f32,
    max_tokens: Option<u32>,
    is_local: bool,
) -> Result<String, String> {
    let mut body = serde_json::json!({
        "model": model,
        "messages": build_openai_messages(system_prompt, &[ChatMessageInput { role: "user".to_string(), content: user_msg.to_string() }]),
        "stream": false,
        "temperature": temperature,
    });
    if let Some(max_tok) = max_tokens {
        body["max_tokens"] = serde_json::json!(max_tok);
    }
    if is_local {
        body["repeat_penalty"] = serde_json::json!(1.12);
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

    let client = match build_temp_http_client() {
        Ok(c) => c,
        Err(e) => {
            return LocalHealthResult {
                healthy: false,
                latency_ms: 0,
                message: e,
            }
        }
    };

    let res = if provider == "gemini" {
        call_gemini_once(
            &client,
            "https://generativelanguage.googleapis.com/v1beta",
            &key,
            chosen_model,
            "Reply with OK.",
            "Ping",
            0.0,
        )
        .await
    } else {
        call_openai_compat_once(
            &client,
            endpoint,
            Some(&key),
            chosen_model,
            "Reply with OK.",
            "Ping",
            0.0,
            Some(32),
            false,
        )
        .await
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

    let client = match build_temp_http_client() {
        Ok(c) => c,
        Err(e) => {
            return LocalHealthResult {
                healthy: false,
                latency_ms: 0,
                message: e,
            }
        }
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
            call_gemini_once(
                &client,
                &provider.base_url,
                k,
                &provider.model_id,
                "Reply with OK.",
                "Ping",
                0.0,
            )
            .await
        }
        "anthropic" => {
            let Some(k) = key.as_deref() else {
                return LocalHealthResult {
                    healthy: false,
                    latency_ms: 0,
                    message: format!("API key required for {}.", provider.name),
                };
            };
            call_anthropic_once(
                &client,
                &provider.base_url,
                k,
                &provider.model_id,
                "Reply with OK.",
                "Ping",
                0.0,
            )
            .await
        }
        _ => {
            let endpoint = openai_chat_endpoint(&provider.base_url);
            call_openai_compat_once(
                &client,
                &endpoint,
                key.as_deref(),
                &provider.model_id,
                "Reply with OK.",
                "Ping",
                0.0,
                Some(32),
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

pub fn build_openai_messages(
    system_prompt: &str,
    messages: &[ChatMessageInput],
) -> Vec<serde_json::Value> {
    let mut out = Vec::with_capacity(messages.len() + 1);
    if !system_prompt.trim().is_empty() {
        out.push(serde_json::json!({
            "role": "system",
            "content": system_prompt
        }));
    }
    for m in messages {
        out.push(serde_json::json!({
            "role": m.role,
            "content": m.content
        }));
    }
    out
}

async fn run_local_json_structuring(
    state: &AiRouterState,
    url: &str,
    desired_local_model: &str,
    display_label: &str,
    action: &str,
    text: &str,
    temperature: f32,
    max_tokens: u32,
) -> Result<String, String> {
    let chunks = chunk_note_for_budget(text, 2800);
    if chunks.is_empty() {
        return Ok(String::new());
    }
    let mut rendered_chunks: Vec<String> = Vec::with_capacity(chunks.len());
    for chunk in chunks {
        if state.cancel_flag.load(Ordering::SeqCst) {
            return Err("AI task cancelled.".to_string());
        }
        let (sys, user_msg) = build_inline_prompt(action, &chunk);
        let raw = tokio::select! {
            biased;
            _ = state.cancel_notify.notified() => return Err("AI task cancelled.".to_string()),
            res = call_openai_compat_once(
                &state.http,
                url,
                None,
                desired_local_model,
                sys,
                &user_msg,
                temperature,
                Some(max_tokens),
                true,
            ) => res.map_err(|e| format!("{display_label} did not respond: {e}"))?,
        };
        rendered_chunks.push(structured_json_to_markdown(action, &chunk, &raw));
    }
    Ok(rendered_chunks.join("\n\n"))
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
    let Ok(_task_guard) = state.task_lock.try_lock() else {
        let msg = "AI is busy with another task. Wait for it to finish or stop it first.".to_string();
        let _ = on_event.send(AiStreamEvent::Error {
            message: msg.clone(),
        });
        return Err(msg);
    };
    state.cancel_flag.store(false, Ordering::SeqCst);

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
                        &state.http,
                        &ext.base_url,
                        k,
                        &ext.model_id,
                        &ext.name,
                        system_prompt,
                        &messages,
                        &state.cancel_flag,
                        &state.cancel_notify,
                        on_event,
                    )
                    .await
                }
                None => Err(format!("API key required for {}.", ext.name)),
            },
            "anthropic" => match key.as_deref() {
                Some(k) => {
                    stream_anthropic(
                        &state.http,
                        &ext.base_url,
                        k,
                        &ext.model_id,
                        &ext.name,
                        system_prompt,
                        &messages,
                        manifest.runtime.chat_temperature,
                        &state.cancel_flag,
                        &state.cancel_notify,
                        on_event,
                    )
                    .await
                }
                None => Err(format!("API key required for {}.", ext.name)),
            },
            _ => {
                let endpoint = openai_chat_endpoint(&ext.base_url);
                stream_openai_compat(
                    &state.http,
                    &endpoint,
                    key.as_deref(),
                    &ext.model_id,
                    build_openai_messages(system_prompt, &messages),
                    manifest.runtime.chat_temperature,
                    None,
                    false,
                    &ext.name,
                    &state.cancel_flag,
                    &state.cancel_notify,
                    on_event,
                )
                .await
            }
        };

        return match result {
            Ok((_acc, _cancelled)) => {
                let _ = on_event.send(AiStreamEvent::Done {
                    provider: ext.name.clone(),
                });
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
                &state.http,
                "https://generativelanguage.googleapis.com/v1beta",
                &key,
                chosen_model,
                label,
                system_prompt,
                &messages,
                &state.cancel_flag,
                &state.cancel_notify,
                on_event,
            )
            .await
        } else {
            stream_openai_compat(
                &state.http,
                endpoint,
                Some(&key),
                chosen_model,
                build_openai_messages(system_prompt, &messages),
                manifest.runtime.chat_temperature,
                None,
                false,
                label,
                &state.cancel_flag,
                &state.cancel_notify,
                on_event,
            )
            .await
        };

        return match result {
            Ok((_acc, _cancelled)) => {
                let _ = on_event.send(AiStreamEvent::Done {
                    provider: label.to_string(),
                });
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
    let _req_guard = state.sidecar.begin_request();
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

    let port = match ensure_local_server_running(&state.sidecar, local_port, &desired_local_model).await {
        Ok(p) => p,
        Err(msg) => {
            let _ = on_event.send(AiStreamEvent::Error {
                message: msg.clone(),
            });
            return Err(msg);
        }
    };

    let ctx = effective_context_size(&cfg);
    let trimmed_messages = trim_messages_to_budget(
        system_prompt,
        &messages,
        ctx,
        manifest.runtime.chat_max_tokens,
    );
    let last_user_text = messages
        .iter()
        .rev()
        .find(|m| m.role == "user")
        .map(|m| m.content.clone())
        .unwrap_or_default();

    let endpoint = format!("http://127.0.0.1:{port}/v1/chat/completions");

    // Route messy-note structuring requests in Chat through the fine-tuned JSON->Markdown pipeline
    // so the 0.8B model never mixes `[[ACTION:...]]` tags with JSON keys or hits `|due=` loops.
    if let Some(note_body) = extract_chat_structuring_note(&last_user_text) {
        return match run_local_json_structuring(
            state,
            &endpoint,
            &desired_local_model,
            &display_label,
            "structure",
            &note_body,
            manifest.runtime.structure_temperature,
            manifest.runtime.structure_max_tokens,
        )
        .await
        {
            Ok(structured_md) => {
                if !structured_md.is_empty() {
                    let _ = on_event.send(AiStreamEvent::Delta {
                        delta: structured_md,
                    });
                }
                let _ = on_event.send(AiStreamEvent::Done {
                    provider: display_label.clone(),
                });
                Ok(display_label)
            }
            Err(err) => {
                let _ = on_event.send(AiStreamEvent::Error {
                    message: err.clone(),
                });
                Err(err)
            }
        };
    }

    let payload = build_openai_messages(system_prompt, &trimmed_messages);
    match stream_openai_compat(
        &state.http,
        &endpoint,
        None,
        &desired_local_model,
        payload,
        cfg.temperature.clamp(0.0, 1.5),
        Some(manifest.runtime.chat_max_tokens),
        true,
        &display_label,
        &state.cancel_flag,
        &state.cancel_notify,
        on_event,
    )
    .await
    {
        Ok((accumulated, cancelled)) => {
            if !cancelled {
                if let Some(action_tag) =
                    synthesize_missing_workspace_action(&last_user_text, &accumulated)
                {
                    let _ = on_event.send(AiStreamEvent::Delta {
                        delta: format!("\n{action_tag}"),
                    });
                }
            }
            let _ = on_event.send(AiStreamEvent::Done {
                provider: display_label.clone(),
            });
            Ok(display_label)
        }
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
    let Ok(_task_guard) = state.task_lock.try_lock() else {
        return Err(
            "AI is busy with another task. Wait for it to finish or stop it first.".to_string(),
        );
    };
    state.cancel_flag.store(false, Ordering::SeqCst);

    let manifest = load_manifest();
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
        let (sys, user_msg) = build_cloud_inline_prompt(action, text);
        let raw = match ext.kind.as_str() {
            "gemini" => {
                let k = key
                    .as_deref()
                    .ok_or_else(|| format!("API key required for {}.", ext.name))?;
                call_gemini_once(&state.http, &ext.base_url, k, &ext.model_id, sys, &user_msg, temp).await?
            }
            "anthropic" => {
                let k = key
                    .as_deref()
                    .ok_or_else(|| format!("API key required for {}.", ext.name))?;
                call_anthropic_once(&state.http, &ext.base_url, k, &ext.model_id, sys, &user_msg, temp).await?
            }
            _ => {
                let endpoint = openai_chat_endpoint(&ext.base_url);
                call_openai_compat_once(
                    &state.http,
                    &endpoint,
                    key.as_deref(),
                    &ext.model_id,
                    sys,
                    &user_msg,
                    temp,
                    None,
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
        let (sys, user_msg) = build_cloud_inline_prompt(action, text);
        let Some(key) = get_api_key(target) else {
            return Err(format!("No API key configured for {label}. Add it in Settings."));
        };
        let chosen_model = selected_model
            .map(|m| m.trim())
            .filter(|m| !m.is_empty())
            .unwrap_or(default_model);

        let raw = if target == "gemini" {
            call_gemini_once(
                &state.http,
                "https://generativelanguage.googleapis.com/v1beta",
                &key,
                chosen_model,
                sys,
                &user_msg,
                temp,
            )
            .await?
        } else {
            call_openai_compat_once(
                &state.http,
                endpoint,
                Some(&key),
                chosen_model,
                sys,
                &user_msg,
                temp,
                None,
                false,
            )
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
    let _req_guard = state.sidecar.begin_request();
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

    let port = ensure_local_server_running(&state.sidecar, local_port, &desired_local_model).await?;
    let url = format!("http://127.0.0.1:{port}/v1/chat/completions");
    let max_tok = Some(manifest.runtime.structure_max_tokens);

    if is_json_structuring_action(action) {
        let out = run_local_json_structuring(
            state,
            &url,
            &desired_local_model,
            &display_label,
            action,
            text,
            temp,
            manifest.runtime.structure_max_tokens,
        )
        .await?;
        return Ok((out, display_label));
    }

    let ctx = effective_context_size(&cfg);
    let safe_chars = (ctx
        .saturating_sub(manifest.runtime.structure_max_tokens)
        .saturating_sub(256)
        .max(256) as usize)
        .saturating_mul(3);
    let bounded_text = truncate_to_char_budget(text, safe_chars);
    let (sys, user_msg) = build_inline_prompt(action, &bounded_text);
    let raw = tokio::select! {
        biased;
        _ = state.cancel_notify.notified() => return Err("AI task cancelled.".to_string()),
        res = call_openai_compat_once(
            &state.http,
            &url,
            None,
            &desired_local_model,
            sys,
            &user_msg,
            temp,
            max_tok,
            true,
        ) => res.map_err(|e| format!("{display_label} did not respond: {e}"))?,
    };
    let final_text = if is_structure_action && action != "extract_todos" {
        guard_structured_output(&bounded_text, &raw)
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

    #[test]
    fn trim_messages_preserves_latest_and_fits_budget() {
        let msgs: Vec<ChatMessageInput> = (0..12)
            .map(|i| ChatMessageInput {
                role: if i % 2 == 0 { "user" } else { "assistant" }.to_string(),
                content: format!("Turn {i}: {}", "word ".repeat(120)),
            })
            .collect();
        let trimmed = trim_messages_to_budget(LUMINAFLOW_CORE_PROMPT, &msgs, 2048, 512);
        assert!(trimmed.len() < msgs.len());
        assert_eq!(trimmed.last().unwrap().content, msgs.last().unwrap().content);
    }

    #[test]
    fn router_state_enforces_single_flight_lock_and_cancel() {
        let state = AiRouterState::default();
        assert!(!state.cancel_active_task());
        let guard = state.task_lock.try_lock().expect("first lock succeeds");
        assert!(state.task_lock.try_lock().is_err(), "concurrent lock rejected");
        assert!(state.cancel_active_task());
        assert!(state.cancel_flag.load(Ordering::SeqCst));
        drop(guard);
        assert!(state.task_lock.try_lock().is_ok());
    }
}
