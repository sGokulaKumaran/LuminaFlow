use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

use super::prompts::LUMINAFLOW_CORE_PROMPT;

#[cfg(target_os = "windows")]
use std::os::windows::io::AsRawHandle;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[cfg(target_os = "windows")]
mod win_job {
    use std::ffi::c_void;
    use std::mem::size_of;
    use std::ptr::null;

    const JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS: u32 = 9;
    const JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE: u32 = 0x0000_2000;

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectBasicLimitInformation {
        per_process_user_time_limit: i64,
        per_job_user_time_limit: i64,
        limit_flags: u32,
        minimum_working_set_size: usize,
        maximum_working_set_size: usize,
        active_process_limit: u32,
        affinity: usize,
        priority_class: u32,
        scheduling_class: u32,
    }

    #[repr(C)]
    #[derive(Default)]
    struct IoCounters {
        read_operation_count: u64,
        write_operation_count: u64,
        other_operation_count: u64,
        read_transfer_count: u64,
        write_transfer_count: u64,
        other_transfer_count: u64,
    }

    #[repr(C)]
    #[derive(Default)]
    struct JobObjectExtendedLimitInformation {
        basic_limit_information: JobObjectBasicLimitInformation,
        io_info: IoCounters,
        process_memory_limit: usize,
        job_memory_limit: usize,
        peak_process_memory_used: usize,
        peak_job_memory_used: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn CreateJobObjectW(lp_job_attributes: *const c_void, lp_name: *const u16) -> isize;
        fn SetInformationJobObject(
            h_job: isize,
            job_object_information_class: u32,
            lp_job_object_information: *const c_void,
            cb_job_object_information_length: u32,
        ) -> i32;
        fn AssignProcessToJobObject(h_job: isize, h_process: isize) -> i32;
        fn CloseHandle(h_object: isize) -> i32;
    }

    pub struct OwnedJobHandle(isize);

    impl Drop for OwnedJobHandle {
        fn drop(&mut self) {
            if self.0 != 0 {
                unsafe {
                    CloseHandle(self.0);
                }
                self.0 = 0;
            }
        }
    }

    /// Creates a Windows Job Object configured with KILL_ON_JOB_CLOSE and attaches `process_handle`.
    /// When the Job Handle is dropped (including on app crash or forced exit), Windows terminates the child.
    pub fn assign_kill_on_close(process_handle: isize) -> Option<OwnedJobHandle> {
        unsafe {
            let job = CreateJobObjectW(null(), null());
            if job == 0 {
                return None;
            }
            let mut info = JobObjectExtendedLimitInformation::default();
            info.basic_limit_information.limit_flags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let ok_set = SetInformationJobObject(
                job,
                JOB_OBJECT_EXTENDED_LIMIT_INFORMATION_CLASS,
                (&info as *const JobObjectExtendedLimitInformation).cast::<c_void>(),
                size_of::<JobObjectExtendedLimitInformation>() as u32,
            );
            if ok_set == 0 {
                CloseHandle(job);
                return None;
            }
            let ok_assign = AssignProcessToJobObject(job, process_handle);
            if ok_assign == 0 {
                CloseHandle(job);
                return None;
            }
            Some(OwnedJobHandle(job))
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod win_job {
    pub struct OwnedJobHandle;
    pub fn assign_kill_on_close(_process_handle: isize) -> Option<OwnedJobHandle> {
        None
    }
}

use win_job::OwnedJobHandle;

const RAW_MANIFEST: &str = include_str!("../../../ai-manifest.json");
const LLAMA_RELEASES_API: &str =
    "https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10";

fn default_parallel_slots() -> u32 {
    1
}
fn default_batch_size() -> u32 {
    512
}
fn default_ubatch_size() -> u32 {
    256
}
fn default_idle_unload_seconds() -> u64 {
    300
}
fn default_chat_max_tokens() -> u32 {
    512
}
fn default_structure_max_tokens() -> u32 {
    640
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiRuntimeManifest {
    pub port: u16,
    pub auto_start: bool,
    pub context_size: u32,
    #[serde(default = "default_parallel_slots")]
    pub parallel_slots: u32,
    #[serde(default = "default_batch_size")]
    pub batch_size: u32,
    #[serde(default = "default_ubatch_size")]
    pub ubatch_size: u32,
    #[serde(default = "default_idle_unload_seconds")]
    pub idle_unload_seconds: u64,
    #[serde(default = "default_chat_max_tokens")]
    pub chat_max_tokens: u32,
    #[serde(default = "default_structure_max_tokens")]
    pub structure_max_tokens: u32,
    pub chat_temperature: f32,
    pub structure_temperature: f32,
    pub gpu_layers: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiManifest {
    pub brand_name: String,
    pub model_filename: String,
    pub download_url: String,
    pub runtime: AiRuntimeManifest,
}

pub fn load_manifest() -> AiManifest {
    serde_json::from_str::<AiManifest>(RAW_MANIFEST).expect("valid ai-manifest.json")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalAiConfig {
    pub active_model: String,
    pub system_prompt: String,
    pub temperature: f32,
    pub context_size: u32,
    pub auto_start: bool,
}

impl Default for LocalAiConfig {
    fn default() -> Self {
        let m = load_manifest();
        Self {
            active_model: m.model_filename,
            system_prompt: LUMINAFLOW_CORE_PROMPT.to_string(),
            temperature: m.runtime.chat_temperature,
            context_size: m.runtime.context_size,
            auto_start: m.runtime.auto_start,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalAiStatus {
    pub binary_installed: bool,
    pub model_installed: bool,
    pub builtin_installed: bool,
    pub server_running: bool,
    pub port: u16,
    pub active_model: Option<String>,
    pub models_dir: String,
    pub available_models: Vec<String>,
    pub custom_models: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalHealthResult {
    pub healthy: bool,
    pub latency_ms: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstallProgressEvent {
    pub stage: String,
    pub progress_pct: u8,
    pub message: String,
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[derive(Default)]
pub struct SidecarState {
    pub child: Mutex<Option<Child>>,
    pub job_handle: Mutex<Option<OwnedJobHandle>>,
    pub port: Mutex<u16>,
    pub active_model: Mutex<Option<String>>,
    pub startup_lock: tokio::sync::Mutex<()>,
    pub active_requests: AtomicUsize,
    pub last_activity_epoch_ms: AtomicU64,
    pub cpu_fallback_active: AtomicBool,
}

impl SidecarState {
    pub fn touch_activity(&self) {
        self.last_activity_epoch_ms
            .store(now_epoch_ms(), Ordering::SeqCst);
    }

    pub fn begin_request(&self) -> ActiveRequestGuard<'_> {
        self.active_requests.fetch_add(1, Ordering::SeqCst);
        self.touch_activity();
        ActiveRequestGuard { sidecar: self }
    }

    pub fn should_unload_for_idle(&self, idle_seconds: u64, current_ms: u64) -> bool {
        if idle_seconds == 0 || self.active_requests.load(Ordering::SeqCst) > 0 {
            return false;
        }
        let has_running_child = self
            .child
            .lock()
            .ok()
            .and_then(|mut g| g.as_mut().map(|c| matches!(c.try_wait(), Ok(None))))
            .unwrap_or(false);
        if !has_running_child {
            return false;
        }
        let last = self.last_activity_epoch_ms.load(Ordering::SeqCst);
        if last == 0 {
            return false;
        }
        current_ms.saturating_sub(last) >= idle_seconds.saturating_mul(1000)
    }
}

pub struct ActiveRequestGuard<'a> {
    sidecar: &'a SidecarState,
}

impl Drop for ActiveRequestGuard<'_> {
    fn drop(&mut self) {
        self.sidecar.active_requests.fetch_sub(1, Ordering::SeqCst);
        self.sidecar.touch_activity();
    }
}

impl Drop for SidecarState {
    fn drop(&mut self) {
        stop_server(self);
    }
}

pub fn luminaflow_data_dir() -> PathBuf {
    let base = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("LuminaFlow")
}

pub fn bin_dir() -> PathBuf {
    luminaflow_data_dir().join("bin")
}

pub fn models_dir() -> PathBuf {
    luminaflow_data_dir().join("models")
}

pub fn config_path() -> PathBuf {
    luminaflow_data_dir().join("ai_config.json")
}

pub fn llama_server_path() -> PathBuf {
    bin_dir().join("llama-server.exe")
}

pub fn default_model_path() -> PathBuf {
    models_dir().join(load_manifest().model_filename)
}

/// Verifies that a `.gguf` file is a real GGUF binary (magic bytes `GGUF` and >= 1 MB),
/// rejecting unpulled ~134-byte Git LFS pointer text files.
pub fn is_valid_gguf(path: &Path) -> bool {
    let Ok(meta) = fs::metadata(path) else {
        return false;
    };
    if meta.len() < 1_048_576 {
        return false;
    }
    let Ok(mut file) = File::open(path) else {
        return false;
    };
    let mut magic = [0u8; 4];
    file.read_exact(&mut magic).is_ok() && &magic == b"GGUF"
}

/// Checks for the bundled repo/app `models/<modelFilename>` file so forks and local dev
/// work immediately without an extra download.
pub fn bundled_model_path() -> Option<PathBuf> {
    let fname = load_manifest().model_filename;
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cwd) = std::env::current_dir() {
        candidates.push(cwd.join("models").join(&fname));
        if let Some(parent) = cwd.parent() {
            candidates.push(parent.join("models").join(&fname));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("models").join(&fname));
        }
    }
    candidates.into_iter().find(|p| is_valid_gguf(p))
}

pub fn resolve_builtin_model_path() -> Option<PathBuf> {
    if let Some(bundled) = bundled_model_path() {
        return Some(bundled);
    }
    let appdata = default_model_path();
    if is_valid_gguf(&appdata) {
        return Some(appdata);
    }
    None
}

pub fn load_local_config() -> LocalAiConfig {
    let path = config_path();
    let Ok(raw) = fs::read_to_string(&path) else {
        return LocalAiConfig::default();
    };
    serde_json::from_str::<LocalAiConfig>(&raw).unwrap_or_default()
}

pub fn save_local_config(cfg: &LocalAiConfig) -> Result<LocalAiConfig, String> {
    fs::create_dir_all(luminaflow_data_dir())
        .map_err(|e| format!("Failed to create LuminaFlow data dir: {e}"))?;
    let sanitized = LocalAiConfig {
        active_model: if cfg.active_model.trim().is_empty() {
            load_manifest().model_filename
        } else {
            cfg.active_model.trim().to_string()
        },
        system_prompt: if cfg.system_prompt.trim().is_empty() {
            LUMINAFLOW_CORE_PROMPT.to_string()
        } else {
            cfg.system_prompt.clone()
        },
        temperature: cfg.temperature.clamp(0.0, 1.5),
        context_size: cfg.context_size.clamp(1024, 32768),
        auto_start: cfg.auto_start,
    };
    let json = serde_json::to_string_pretty(&sanitized)
        .map_err(|e| format!("Serialize config error: {e}"))?;
    fs::write(config_path(), json).map_err(|e| format!("Write config error: {e}"))?;
    Ok(sanitized)
}

pub fn list_gguf_models() -> Vec<String> {
    let dir = models_dir();
    let Ok(entries) = fs::read_dir(&dir) else {
        return Vec::new();
    };
    let mut out: Vec<String> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            if name.to_lowercase().ends_with(".gguf") {
                Some(name)
            } else {
                None
            }
        })
        .collect();
    out.sort();
    out
}

pub fn get_local_status(state: &SidecarState, default_port: u16) -> LocalAiStatus {
    let mut running = false;
    if let Ok(mut guard) = state.child.lock() {
        if let Some(child) = guard.as_mut() {
            match child.try_wait() {
                Ok(None) => running = true,
                _ => {
                    *guard = None;
                }
            }
        }
    }
    let port = state
        .port
        .lock()
        .ok()
        .map(|p| if *p == 0 { default_port } else { *p })
        .unwrap_or(default_port);
    let cfg = load_local_config();
    let active_model = state
        .active_model
        .lock()
        .ok()
        .and_then(|m| m.clone())
        .or_else(|| Some(cfg.active_model));
    let manifest = load_manifest();
    let builtin_installed = resolve_builtin_model_path().is_some();
    let mut models = list_gguf_models();
    if builtin_installed && !models.iter().any(|m| m == &manifest.model_filename) {
        models.insert(0, manifest.model_filename.clone());
    }
    let custom_models: Vec<String> = models
        .iter()
        .filter(|m| *m != &manifest.model_filename)
        .cloned()
        .collect();

    LocalAiStatus {
        binary_installed: llama_server_path().exists(),
        model_installed: builtin_installed || !models.is_empty(),
        builtin_installed,
        server_running: running,
        port,
        active_model,
        models_dir: models_dir().to_string_lossy().to_string(),
        available_models: models,
        custom_models,
    }
}

/// Terminates any orphaned `llama-server.exe` processes launched by LuminaFlow or bound to `port`,
/// preserving `keep_pid` if our current managed sidecar is running.
pub fn cleanup_stale_luminaflow_servers(keep_pid: Option<u32>, port: u16) {
    #[cfg(target_os = "windows")]
    {
        let bin_lower = llama_server_path().to_string_lossy().to_lowercase();
        let keep_expr = keep_pid
            .map(|p| format!("$_.ProcessId -ne {p}"))
            .unwrap_or_else(|| "$true".to_string());
        let port_pat = format!("--port {port}");
        let script = format!(
            "Get-CimInstance Win32_Process -Filter \"Name = 'llama-server.exe'\" -ErrorAction SilentlyContinue | Where-Object {{ {keep_expr} -and ($_.CommandLine -like '*{port_pat}*' -or ($_.ExecutablePath -and $_.ExecutablePath.ToLower() -eq '{bin_lower}')) }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}"
        );
        let mut cmd = Command::new("powershell");
        cmd.arg("-NoProfile")
            .arg("-NonInteractive")
            .arg("-Command")
            .arg(script)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW);
        let _ = cmd.status();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (keep_pid, port);
    }
}

pub fn effective_context_size(cfg: &LocalAiConfig) -> u32 {
    cfg.context_size.clamp(1024, 8192)
}

pub fn start_server(
    state: &SidecarState,
    port: u16,
    model_name: Option<&str>,
) -> Result<(), String> {
    start_server_with_layers(state, port, model_name, None)
}

pub fn start_server_with_layers(
    state: &SidecarState,
    port: u16,
    model_name: Option<&str>,
    gpu_layers_override: Option<u32>,
) -> Result<(), String> {
    let server_bin = llama_server_path();
    if !server_bin.exists() {
        return Err("llama-server.exe is not installed yet. Install it in Settings.".to_string());
    }

    let cfg = load_local_config();
    let desired = model_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| cfg.active_model.clone());

    let manifest = load_manifest();
    let model_file = {
        let candidate = models_dir().join(&desired);
        if desired == manifest.model_filename {
            resolve_builtin_model_path().unwrap_or(candidate)
        } else if candidate.exists() {
            candidate
        } else if let Some(builtin) = resolve_builtin_model_path() {
            builtin
        } else if let Some(first) = list_gguf_models().into_iter().next() {
            models_dir().join(first)
        } else {
            candidate
        }
    };

    if !model_file.exists() {
        return Err(format!(
            "Model file not found: {}",
            model_file.to_string_lossy()
        ));
    }

    stop_server(state);
    cleanup_stale_luminaflow_servers(None, port);

    let ctx = effective_context_size(&cfg);
    let ngl = gpu_layers_override.unwrap_or(manifest.runtime.gpu_layers);

    let mut cmd = Command::new(&server_bin);
    cmd.arg("--host")
        .arg("127.0.0.1")
        .arg("--port")
        .arg(port.to_string())
        .arg("-m")
        .arg(&model_file)
        .arg("-c")
        .arg(ctx.to_string())
        .arg("-np")
        .arg(manifest.runtime.parallel_slots.max(1).to_string())
        .arg("-b")
        .arg(manifest.runtime.batch_size.max(128).to_string())
        .arg("-ub")
        .arg(manifest.runtime.ubatch_size.max(64).to_string())
        .arg("-ngl")
        .arg(ngl.to_string())
        .arg("--reasoning")
        .arg("off")
        .arg("--log-disable")
        .stdout(Stdio::null())
        .stderr(Stdio::null());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start llama-server.exe: {e}"))?;

    #[cfg(target_os = "windows")]
    let job = win_job::assign_kill_on_close(child.as_raw_handle() as isize);
    #[cfg(not(target_os = "windows"))]
    let job = win_job::assign_kill_on_close(0);

    if let Ok(mut guard) = state.child.lock() {
        *guard = Some(child);
    }
    if let Ok(mut jguard) = state.job_handle.lock() {
        *jguard = job;
    }
    if let Ok(mut p) = state.port.lock() {
        *p = port;
    }
    if let Ok(mut m) = state.active_model.lock() {
        *m = model_file
            .file_name()
            .map(|n| n.to_string_lossy().to_string());
    }
    state.cpu_fallback_active.store(ngl == 0, Ordering::SeqCst);
    state.touch_activity();
    Ok(())
}

pub fn stop_server(state: &SidecarState) {
    if let Ok(mut guard) = state.child.lock() {
        if let Some(mut child) = guard.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
    if let Ok(mut jguard) = state.job_handle.lock() {
        *jguard = None;
    }
    state.cpu_fallback_active.store(false, Ordering::SeqCst);
}

/// Ensures the managed local `llama-server.exe` is running with `desired_local_model` and healthy,
/// retrying once with `-ngl 0` (CPU-only fallback) if Vulkan/VRAM startup fails.
pub async fn ensure_local_server_running(
    state: &SidecarState,
    local_port: u16,
    desired_local_model: &str,
) -> Result<u16, String> {
    let _startup_guard = state.startup_lock.lock().await;
    let status = get_local_status(state, local_port);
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

    if status.server_running && !need_switch {
        if check_server_health(status.port).await.healthy {
            state.touch_activity();
            return Ok(status.port);
        }
    }

    start_server_with_layers(state, local_port, Some(desired_local_model), None)?;
    if wait_for_server_ready(local_port, 15_000).await {
        state.touch_activity();
        return Ok(local_port);
    }

    // Automatic CPU fallback if Vulkan offload failed (e.g., low VRAM or driver issue)
    let manifest = load_manifest();
    if manifest.runtime.gpu_layers > 0 {
        start_server_with_layers(state, local_port, Some(desired_local_model), Some(0))?;
        if wait_for_server_ready(local_port, 15_000).await {
            state.touch_activity();
            return Ok(local_port);
        }
    }

    stop_server(state);
    Err("LuminaFlow AI server failed to start on GPU or CPU fallback.".to_string())
}

pub async fn prewarm_local_server(
    state: &SidecarState,
    local_port: u16,
    desired_model: Option<&str>,
) -> Result<bool, String> {
    let manifest = load_manifest();
    let cfg = load_local_config();
    let model = desired_model
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if cfg.active_model.trim().is_empty() {
                manifest.model_filename.as_str()
            } else {
                cfg.active_model.as_str()
            }
        })
        .to_string();
    let status = get_local_status(state, local_port);
    if !status.binary_installed || !status.model_installed {
        return Ok(false);
    }
    ensure_local_server_running(state, local_port, &model).await?;
    Ok(true)
}

pub fn spawn_idle_reaper(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(30)).await;
            let idle_secs = load_manifest().runtime.idle_unload_seconds;
            if let Some(router_state) = app.try_state::<super::router::AiRouterState>() {
                if router_state
                    .sidecar
                    .should_unload_for_idle(idle_secs, now_epoch_ms())
                {
                    stop_server(&router_state.sidecar);
                }
            }
        }
    });
}

pub async fn wait_for_server_ready(port: u16, timeout_ms: u64) -> bool {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_millis(800))
        .build()
    {
        Ok(c) => c,
        Err(_) => return false,
    };
    let url = format!("http://127.0.0.1:{port}/health");
    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    while Instant::now() < deadline {
        if let Ok(resp) = client.get(&url).send().await {
            if resp.status().is_success() {
                return true;
            }
        }
        tokio::time::sleep(Duration::from_millis(250)).await;
    }
    false
}

pub async fn check_server_health(port: u16) -> LocalHealthResult {
    let started = Instant::now();
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return LocalHealthResult {
                healthy: false,
                latency_ms: 0,
                message: format!("HTTP client error: {e}"),
            }
        }
    };
    let url = format!("http://127.0.0.1:{port}/health");
    match client.get(&url).send().await {
        Ok(resp) if resp.status().is_success() => LocalHealthResult {
            healthy: true,
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!("Connected to llama-server on 127.0.0.1:{port}"),
        },
        Ok(resp) => LocalHealthResult {
            healthy: false,
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!("Server returned HTTP {}", resp.status()),
        },
        Err(e) => LocalHealthResult {
            healthy: false,
            latency_ms: started.elapsed().as_millis() as u64,
            message: format!("Not reachable on 127.0.0.1:{port}: {e}"),
        },
    }
}

pub fn import_custom_gguf(source_path: &str) -> Result<String, String> {
    let src = PathBuf::from(source_path.trim());
    if !src.exists() {
        return Err(format!("File not found: {}", src.display()));
    }
    let fname = src
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .ok_or_else(|| "Invalid file path".to_string())?;
    if !fname.to_lowercase().ends_with(".gguf") {
        return Err("Only .gguf model files are supported.".to_string());
    }
    fs::create_dir_all(models_dir()).map_err(|e| format!("Failed to create models dir: {e}"))?;
    let dest = models_dir().join(&fname);
    if src != dest {
        fs::copy(&src, &dest).map_err(|e| format!("Failed to copy model: {e}"))?;
    }
    Ok(fname)
}

pub fn open_models_folder() -> Result<(), String> {
    fs::create_dir_all(models_dir()).map_err(|e| format!("Failed to create models dir: {e}"))?;
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(models_dir())
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }
    Ok(())
}

fn emit_progress(app: &AppHandle, stage: &str, pct: u8, msg: &str) {
    let _ = app.emit(
        "ai://install-progress",
        InstallProgressEvent {
            stage: stage.to_string(),
            progress_pct: pct,
            message: msg.to_string(),
        },
    );
}

async fn download_file_with_progress(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    app: &AppHandle,
    stage: &str,
    label: &str,
) -> Result<(), String> {
    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Download request failed for {label}: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("HTTP {} downloading {label}", resp.status()));
    }
    let total = resp.content_length().unwrap_or(0);
    let tmp_path = dest.with_extension("part");
    let mut file = File::create(&tmp_path)
        .map_err(|e| format!("Failed to create {}: {e}", tmp_path.display()))?;

    let mut downloaded: u64 = 0;
    let mut last_pct: u8 = 0;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Stream error downloading {label}: {e}"))?;
        file.write_all(&bytes)
            .map_err(|e| format!("Write error for {label}: {e}"))?;
        downloaded += bytes.len() as u64;
        if total > 0 {
            let pct = ((downloaded * 100) / total).min(100) as u8;
            if pct >= last_pct + 5 || pct == 100 {
                last_pct = pct;
                emit_progress(app, stage, pct, &format!("Downloading {label} ({pct}%)..."));
            }
        }
    }
    file.flush().map_err(|e| format!("Flush error: {e}"))?;
    drop(file);
    fs::rename(&tmp_path, dest).map_err(|e| format!("Rename error: {e}"))?;
    Ok(())
}

pub async fn install_default_local_ai(app: &AppHandle) -> Result<(), String> {
    fs::create_dir_all(bin_dir()).map_err(|e| format!("Failed to create bin dir: {e}"))?;
    fs::create_dir_all(models_dir()).map_err(|e| format!("Failed to create models dir: {e}"))?;

    let client = reqwest::Client::builder()
        .user_agent("LuminaFlow/0.1")
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    if !llama_server_path().exists() {
        emit_progress(app, "binary", 0, "Fetching latest llama.cpp release...");
        let releases: serde_json::Value = client
            .get(LLAMA_RELEASES_API)
            .send()
            .await
            .map_err(|e| format!("GitHub release lookup failed: {e}"))?
            .json()
            .await
            .map_err(|e| format!("Invalid GitHub release JSON: {e}"))?;

        let asset_url = releases
            .as_array()
            .and_then(|rels| {
                rels.iter().find_map(|rel| {
                    rel["assets"].as_array().and_then(|arr| {
                        arr.iter()
                            .find_map(|a| {
                                let name = a["name"].as_str()?;
                                if name.ends_with("bin-win-vulkan-x64.zip") {
                                    a["browser_download_url"].as_str().map(String::from)
                                } else {
                                    None
                                }
                            })
                            .or_else(|| {
                                arr.iter().find_map(|a| {
                                    let name = a["name"].as_str()?;
                                    if name.ends_with("bin-win-cpu-x64.zip") {
                                        a["browser_download_url"].as_str().map(String::from)
                                    } else {
                                        None
                                    }
                                })
                            })
                    })
                })
            })
            .ok_or_else(|| "Could not find Windows x64 llama.cpp binary asset".to_string())?;

        let zip_path = bin_dir().join("llama-win-x64.zip");
        download_file_with_progress(
            &client,
            &asset_url,
            &zip_path,
            app,
            "binary",
            "llama-server.exe",
        )
        .await?;

        emit_progress(app, "binary", 95, "Extracting llama-server.exe...");
        let zip_file = File::open(&zip_path).map_err(|e| format!("Open zip failed: {e}"))?;
        let mut archive =
            zip::ZipArchive::new(zip_file).map_err(|e| format!("Zip parse failed: {e}"))?;

        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Zip entry error: {e}"))?;
            let Some(fname) = entry
                .enclosed_name()
                .and_then(|p| p.file_name().map(|n| n.to_string_lossy().to_string()))
            else {
                continue;
            };
            let lower = fname.to_lowercase();
            if lower == "llama-server.exe" || lower.ends_with(".dll") {
                let out_path = bin_dir().join(&fname);
                let mut out_file =
                    File::create(&out_path).map_err(|e| format!("Create {fname} failed: {e}"))?;
                io::copy(&mut entry, &mut out_file)
                    .map_err(|e| format!("Extract {fname} failed: {e}"))?;
            }
        }
        let _ = fs::remove_file(&zip_path);
        emit_progress(app, "binary", 100, "llama-server.exe installed.");
    }

    let manifest = load_manifest();
    if resolve_builtin_model_path().is_none() {
        emit_progress(app, "model", 0, "Downloading LuminaFlow AI...");
        download_file_with_progress(
            &client,
            &manifest.download_url,
            &default_model_path(),
            app,
            "model",
            &manifest.brand_name,
        )
        .await?;
        emit_progress(app, "model", 100, "LuminaFlow AI ready.");
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_deserializes_with_expected_defaults() {
        let m = load_manifest();
        assert_eq!(m.brand_name, "LuminaFlow AI");
        assert!(m.model_filename.ends_with(".gguf"));
        assert!(m.runtime.port >= 1024);
        assert_eq!(m.runtime.context_size, 2048);
        assert_eq!(m.runtime.parallel_slots, 1);
        assert!(!m.runtime.auto_start);
        assert_eq!(m.runtime.idle_unload_seconds, 300);
        assert!(m.runtime.gpu_layers > 0);
        assert!(m.runtime.structure_temperature <= 0.25);
    }

    #[test]
    fn effective_context_clamps_within_safe_bounds() {
        let mut cfg = LocalAiConfig::default();
        assert_eq!(effective_context_size(&cfg), 2048);
        cfg.context_size = 512;
        assert_eq!(effective_context_size(&cfg), 1024);
        cfg.context_size = 16384;
        assert_eq!(effective_context_size(&cfg), 8192);
    }

    #[test]
    fn idle_unload_never_fires_while_request_active() {
        let state = SidecarState::default();
        assert!(!state.should_unload_for_idle(300, now_epoch_ms() + 999_999));
        let _guard = state.begin_request();
        assert_eq!(state.active_requests.load(Ordering::SeqCst), 1);
        assert!(!state.should_unload_for_idle(300, now_epoch_ms() + 999_999));
        drop(_guard);
        assert_eq!(state.active_requests.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn is_valid_gguf_rejects_git_lfs_pointer_text() {
        let dir = std::env::temp_dir();
        let p = dir.join(format!("lfs_ptr_{}.gguf", uuid::Uuid::new_v4()));
        let ptr = "version https://git-lfs.github.com/spec/v1\noid sha256:0000\nsize 547308480\n";
        fs::write(&p, ptr).unwrap();
        assert!(!is_valid_gguf(&p));
        let _ = fs::remove_file(&p);
    }
}
