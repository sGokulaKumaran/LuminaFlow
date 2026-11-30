pub mod local_sidecar;
pub mod prompts;
pub mod providers;
pub mod router;
pub mod vault;

use serde::{Deserialize, Serialize};
use tauri::{ipc::Channel, AppHandle, State};

use local_sidecar::{
    check_server_health, get_local_status, import_custom_gguf, install_default_local_ai,
    load_local_config, load_manifest, open_models_folder, prewarm_local_server, save_local_config,
    start_server, stop_server, wait_for_server_ready, LocalAiConfig, LocalAiStatus,
    LocalHealthResult,
};
use providers::{
    delete_external_provider, list_external_providers, save_external_provider, ExternalAiProvider,
    SaveExternalProviderInput,
};
use router::{
    default_system_prompt, route_and_stream, run_inline_once, test_cloud_provider,
    test_external_provider, AiRouterState, AiStreamEvent, ChatMessageInput,
};
use vault::{delete_api_key, list_provider_statuses, set_api_key, ProviderKeyStatus};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiSystemStatus {
    pub local: LocalAiStatus,
    pub cloud_providers: Vec<ProviderKeyStatus>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InlineAiResponse {
    pub text: String,
    pub provider: String,
}

#[tauri::command]
pub fn ai_get_status(state: State<'_, AiRouterState>, local_port: Option<u16>) -> AiSystemStatus {
    AiSystemStatus {
        local: get_local_status(&state.sidecar, local_port.unwrap_or(11435)),
        cloud_providers: list_provider_statuses(),
    }
}

#[tauri::command]
pub fn ai_get_local_config() -> LocalAiConfig {
    load_local_config()
}

#[tauri::command]
pub fn ai_update_local_config(config: LocalAiConfig) -> Result<LocalAiConfig, String> {
    save_local_config(&config)
}

#[tauri::command]
pub async fn ai_test_local_connection(local_port: Option<u16>) -> LocalHealthResult {
    check_server_health(local_port.unwrap_or(11435)).await
}

#[tauri::command]
pub fn ai_import_local_model(
    state: State<'_, AiRouterState>,
    source_path: String,
    local_port: Option<u16>,
) -> Result<LocalAiStatus, String> {
    let fname = import_custom_gguf(&source_path)?;
    let mut cfg = load_local_config();
    cfg.active_model = fname.clone();
    let _ = save_local_config(&cfg);
    let port = local_port.unwrap_or(11435);
    let current = get_local_status(&state.sidecar, port);
    if current.server_running || current.binary_installed {
        let _ = start_server(&state.sidecar, port, Some(&fname));
    }
    Ok(get_local_status(&state.sidecar, port))
}

#[tauri::command]
pub fn ai_open_models_folder() -> Result<(), String> {
    open_models_folder()
}

#[tauri::command]
pub async fn ai_install_local_model(
    app: AppHandle,
    state: State<'_, AiRouterState>,
    local_port: Option<u16>,
) -> Result<LocalAiStatus, String> {
    install_default_local_ai(&app).await?;
    let port = local_port.unwrap_or(11435);
    let _ = start_server(&state.sidecar, port, None);
    let _ = wait_for_server_ready(port, 15_000).await;
    Ok(get_local_status(&state.sidecar, port))
}

#[tauri::command]
pub async fn ai_start_local_server(
    state: State<'_, AiRouterState>,
    local_port: Option<u16>,
    model_name: Option<String>,
) -> Result<LocalAiStatus, String> {
    let port = local_port.unwrap_or(11435);
    start_server(&state.sidecar, port, model_name.as_deref())?;
    let _ = wait_for_server_ready(port, 15_000).await;
    Ok(get_local_status(&state.sidecar, port))
}

#[tauri::command]
pub fn ai_stop_local_server(
    state: State<'_, AiRouterState>,
    local_port: Option<u16>,
) -> LocalAiStatus {
    stop_server(&state.sidecar);
    get_local_status(&state.sidecar, local_port.unwrap_or(11435))
}

#[tauri::command]
pub async fn ai_prewarm_local(
    state: State<'_, AiRouterState>,
    local_port: Option<u16>,
    selected_provider: Option<String>,
    selected_model: Option<String>,
) -> Result<bool, String> {
    let provider = selected_provider
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("luminaflow");
    if provider != "luminaflow" && provider != "local_custom" {
        return Ok(false);
    }
    let default_port = load_manifest().runtime.port;
    prewarm_local_server(
        &state.sidecar,
        local_port.unwrap_or(default_port),
        selected_model.as_deref(),
    )
    .await
}

#[tauri::command]
pub fn ai_cancel_active_task(state: State<'_, AiRouterState>) -> bool {
    state.cancel_active_task()
}

#[tauri::command]
pub fn ai_set_api_key(provider: String, api_key: String) -> Result<Vec<ProviderKeyStatus>, String> {
    set_api_key(&provider, &api_key)?;
    Ok(list_provider_statuses())
}

#[tauri::command]
pub fn ai_delete_api_key(provider: String) -> Result<Vec<ProviderKeyStatus>, String> {
    delete_api_key(&provider)?;
    Ok(list_provider_statuses())
}

#[tauri::command]
pub fn ai_list_providers() -> Vec<ExternalAiProvider> {
    list_external_providers()
}

#[tauri::command]
pub fn ai_save_provider(
    input: SaveExternalProviderInput,
) -> Result<Vec<ExternalAiProvider>, String> {
    save_external_provider(input)
}

#[tauri::command]
pub fn ai_delete_provider(id: String) -> Result<Vec<ExternalAiProvider>, String> {
    delete_external_provider(&id)
}

#[tauri::command]
pub async fn ai_test_provider(id: String) -> LocalHealthResult {
    test_external_provider(&id).await
}

#[tauri::command]
pub async fn ai_test_cloud_provider(
    provider: String,
    model: Option<String>,
) -> LocalHealthResult {
    test_cloud_provider(&provider, model.as_deref()).await
}

#[tauri::command]
pub async fn ai_chat_stream(
    state: State<'_, AiRouterState>,
    messages: Vec<ChatMessageInput>,
    enable_local: bool,
    enable_only_local: bool,
    local_port: Option<u16>,
    selected_provider: Option<String>,
    selected_model: Option<String>,
    on_event: Channel<AiStreamEvent>,
) -> Result<String, String> {
    let default_port = load_manifest().runtime.port;
    let cfg = load_local_config();
    let sys_prompt = if cfg.system_prompt.trim().is_empty() {
        default_system_prompt().to_string()
    } else {
        cfg.system_prompt
    };
    route_and_stream(
        &state,
        &sys_prompt,
        messages,
        enable_local,
        enable_only_local,
        local_port.unwrap_or(default_port),
        selected_provider.as_deref(),
        selected_model.as_deref(),
        &on_event,
    )
    .await
}

#[tauri::command]
pub async fn ai_inline_action(
    state: State<'_, AiRouterState>,
    action: String,
    text: String,
    enable_local: bool,
    enable_only_local: bool,
    local_port: Option<u16>,
    selected_provider: Option<String>,
    selected_model: Option<String>,
) -> Result<InlineAiResponse, String> {
    let default_port = load_manifest().runtime.port;
    let (result_text, provider) = run_inline_once(
        &state,
        &action,
        &text,
        enable_local,
        enable_only_local,
        local_port.unwrap_or(default_port),
        selected_provider.as_deref(),
        selected_model.as_deref(),
    )
    .await?;
    Ok(InlineAiResponse {
        text: result_text,
        provider,
    })
}
