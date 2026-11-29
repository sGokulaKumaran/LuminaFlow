import { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Activity,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  FolderOpen,
  KeyRound,
  Moon,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Square,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { isTauriRuntime } from '../../lib/tauri';
import { useAiStore } from '../../stores/useAiStore';
import { useAppStore } from '../../stores/useAppStore';

const CLOUD_PROVIDERS = [
  { id: 'gemini', label: 'Google Gemini' },
  { id: 'openrouter', label: 'OpenRouter' },
  { id: 'nvidia_nim', label: 'NVIDIA NIM' },
  { id: 'grok', label: 'xAI Grok' },
] as const;

export function SettingsWorkspace() {
  const status = useAiStore((s) => s.status);
  const localConfig = useAiStore((s) => s.localConfig);
  const connectionHealth = useAiStore((s) => s.connectionHealth);
  const installProgress = useAiStore((s) => s.installProgress);
  const error = useAiStore((s) => s.error);

  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const loadLocalConfig = useAiStore((s) => s.loadLocalConfig);
  const saveLocalConfig = useAiStore((s) => s.saveLocalConfig);
  const resetLocalConfig = useAiStore((s) => s.resetLocalConfig);
  const testLocalConnection = useAiStore((s) => s.testLocalConnection);
  const installDefaultLocalModel = useAiStore(
    (s) => s.installDefaultLocalModel,
  );
  const importLocalModel = useAiStore((s) => s.importLocalModel);
  const openModelsFolder = useAiStore((s) => s.openModelsFolder);
  const startLocalServer = useAiStore((s) => s.startLocalServer);
  const stopLocalServer = useAiStore((s) => s.stopLocalServer);
  const saveApiKey = useAiStore((s) => s.saveApiKey);
  const removeApiKey = useAiStore((s) => s.removeApiKey);

  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const settings = useAppStore((s) => s.settings);
  const patchSettings = useAppStore((s) => s.patchSettings);

  const [promptDraft, setPromptDraft] = useState(localConfig.system_prompt);
  const [portDraft, setPortDraft] = useState(String(settings.llama_server_port || 11435));
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    void refreshStatus();
    void loadLocalConfig();
  }, [refreshStatus, loadLocalConfig]);

  useEffect(() => {
    setPromptDraft(localConfig.system_prompt);
  }, [localConfig.system_prompt]);

  useEffect(() => {
    setPortDraft(String(settings.llama_server_port || 11435));
  }, [settings.llama_server_port]);

  const local = status?.local;

  const flashSaved = (msg: string) => {
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(null), 2400);
  };

  const handleImportGguf = async () => {
    if (!isTauriRuntime()) {
      flashSaved('Import .gguf file picker is available in the desktop app.');
      return;
    }
    const selected = await open({
      multiple: false,
      filters: [{ name: 'GGUF Models', extensions: ['gguf'] }],
    });
    if (typeof selected === 'string' && selected.trim()) {
      await importLocalModel(selected);
      flashSaved('Imported & activated GGUF model.');
    }
  };

  return (
    <div
      data-testid="settings-workspace"
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-canvas p-6"
    >
      <div className="mx-auto w-full max-w-2xl space-y-6 pb-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-ink">
              Settings &amp; Local AI
            </h1>
            <p className="text-xs text-ink-muted">
              Manage your offline LuminaFlow (Qwen 3.5 0.8B) model, prompt
              behavior, appearance, and notifications.
            </p>
          </div>
          {savedBanner && (
            <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-medium text-emerald-400">
              {savedBanner}
            </span>
          )}
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        {/* 1. LuminaFlow Offline Local Model (Qwen 3.5 0.8B + llama.cpp) */}
        <section className="rounded-2xl border border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-prism-indigo/15 text-prism-cyan">
                <Cpu size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  LuminaFlow Offline Model (Qwen 3.5 0.8B Fine-Tuned + llama.cpp)
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Runs 100% locally and privately on your device — zero internet
                  or API key required.
                </p>
              </div>
            </div>

            <span
              data-testid="local-ai-status-badge"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                local?.server_running
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : local?.binary_installed && local?.model_installed
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'bg-elevated text-ink-muted'
              }`}
            >
              {local?.server_running
                ? 'Running'
                : local?.binary_installed && local?.model_installed
                  ? 'Ready (Stopped)'
                  : 'Not Installed'}
            </span>
          </div>

          {/* Model Picker, Port, Auto-Start */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1 rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-[11px] text-ink-muted">Active GGUF Model</span>
              <select
                data-testid="local-model-select"
                value={localConfig.active_model}
                onChange={(e) => {
                  void saveLocalConfig({ active_model: e.target.value });
                  flashSaved('Active model updated.');
                }}
                className="bg-transparent text-xs font-medium text-ink focus:outline-none"
              >
                {local?.available_models && local.available_models.length > 0 ? (
                  local.available_models.map((m) => (
                    <option key={m} value={m} className="bg-surface text-ink">
                      {m}
                    </option>
                  ))
                ) : (
                  <option
                    value="Qwen3.5-0.8B-LuminaFlow-FT.gguf"
                    className="bg-surface text-ink"
                  >
                    Qwen3.5-0.8B-LuminaFlow-FT.gguf
                  </option>
                )}
              </select>
            </label>

            <div className="flex items-end gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-[11px] text-ink-muted">
                  llama-server Port
                </span>
                <input
                  type="number"
                  data-testid="local-port-input"
                  min={1024}
                  max={65535}
                  value={portDraft}
                  onChange={(e) => setPortDraft(e.target.value)}
                  className="bg-transparent text-xs font-medium text-ink focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  const num = Number(portDraft);
                  if (num >= 1024 && num <= 65535) {
                    void patchSettings({ llama_server_port: num });
                    flashSaved(`Port saved (${num}).`);
                  }
                }}
                className="rounded-lg bg-elevated px-2 py-1 text-[11px] text-ink hover:text-prism-cyan"
              >
                Save
              </button>
            </div>

            <label className="flex items-center justify-between rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-ink-secondary">Auto-start on launch</span>
              <input
                type="checkbox"
                checked={localConfig.auto_start}
                onChange={(e) =>
                  void saveLocalConfig({ auto_start: e.target.checked })
                }
                className="accent-prism-cyan"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-ink-secondary">Local-Only (Offline)</span>
              <input
                type="checkbox"
                checked={settings.enable_only_local_models}
                onChange={(e) =>
                  void patchSettings({
                    enable_local_models: true,
                    enable_only_local_models: e.target.checked,
                  })
                }
                className="accent-prism-cyan"
              />
            </label>
          </div>

          {installProgress && (
            <div className="space-y-1.5 rounded-xl border border-subtle bg-canvas p-3">
              <div className="flex items-center justify-between text-[11px] text-ink-secondary">
                <span>{installProgress.message}</span>
                <span>{installProgress.pct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                <div
                  className="h-full bg-prism-cyan transition-all"
                  style={{ width: `${installProgress.pct}%` }}
                />
              </div>
            </div>
          )}

          {connectionHealth && (
            <div
              data-testid="local-health-banner"
              className={`rounded-xl border px-3 py-2 text-[11px] ${
                connectionHealth.healthy
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
              }`}
            >
              {connectionHealth.message}
              {connectionHealth.healthy ? ` (${connectionHealth.latency_ms}ms)` : ''}
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {(!local?.binary_installed || !local?.model_installed) && (
              <button
                type="button"
                data-testid="install-local-ai-btn"
                disabled={Boolean(installProgress)}
                onClick={() => void installDefaultLocalModel()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-3.5 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Download size={14} />
                <span>Install Qwen 3.5 0.8B</span>
              </button>
            )}

            {local?.binary_installed && local?.model_installed && (
              <>
                {local.server_running ? (
                  <button
                    type="button"
                    data-testid="stop-local-ai-btn"
                    onClick={() => void stopLocalServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    <Square size={12} />
                    <span>Stop Server</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="start-local-ai-btn"
                    onClick={() => void startLocalServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <Play size={12} />
                    <span>Start Server</span>
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              data-testid="test-local-ai-btn"
              onClick={() => void testLocalConnection()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-canvas px-3 py-1.5 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink"
            >
              <Activity size={13} />
              <span>Test Connection</span>
            </button>

            <button
              type="button"
              onClick={() => void handleImportGguf()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-canvas px-3 py-1.5 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink"
            >
              <Upload size={13} />
              <span>Import .gguf</span>
            </button>

            <button
              type="button"
              onClick={() => void openModelsFolder()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-canvas px-3 py-1.5 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink"
            >
              <FolderOpen size={13} />
              <span>Models Folder</span>
            </button>
          </div>
        </section>

        {/* 2. Model Behavior & LuminaFlow System Prompt */}
        <section className="rounded-2xl border border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-prism-cyan">
                <Sliders size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  LuminaFlow Persona &amp; Model Tuning
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Edit how LuminaFlow structures messy notes, chats, and creates
                  To-Dos &amp; Notes.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="reset-local-prompt-btn"
              onClick={() => {
                void resetLocalConfig();
                flashSaved('Reset to LuminaFlow defaults.');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle px-2.5 py-1 text-[11px] text-ink-secondary hover:border-strong hover:text-ink"
            >
              <RotateCcw size={12} />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-ink-secondary">
              System Prompt (Guidance for Qwen 3.5 0.8B)
            </label>
            <textarea
              data-testid="local-system-prompt-input"
              rows={5}
              value={promptDraft}
              onChange={(e) => setPromptDraft(e.target.value)}
              className="w-full rounded-xl border border-subtle bg-canvas p-3 font-mono text-[11px] text-ink focus:border-prism-cyan focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="flex flex-col gap-1.5 rounded-xl border border-subtle bg-canvas px-3 py-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-ink-muted">Temperature</span>
                <span className="font-medium text-ink">
                  {localConfig.temperature.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1.2}
                step={0.05}
                value={localConfig.temperature}
                onChange={(e) =>
                  void saveLocalConfig({ temperature: Number(e.target.value) })
                }
                className="accent-prism-cyan"
              />
            </label>

            <label className="flex flex-col gap-1 rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-[11px] text-ink-muted">Context Window</span>
              <select
                value={localConfig.context_size}
                onChange={(e) =>
                  void saveLocalConfig({ context_size: Number(e.target.value) })
                }
                className="bg-transparent text-xs font-medium text-ink focus:outline-none"
              >
                <option value={2048} className="bg-surface text-ink">
                  2,048 tokens (Fastest)
                </option>
                <option value={4096} className="bg-surface text-ink">
                  4,096 tokens (Recommended)
                </option>
                <option value={8192} className="bg-surface text-ink">
                  8,192 tokens (Long Notes)
                </option>
              </select>
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              data-testid="save-local-prompt-btn"
              onClick={() => {
                void saveLocalConfig({ system_prompt: promptDraft });
                flashSaved('Prompt & tuning saved.');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
            >
              <Save size={13} />
              <span>Save Prompt</span>
            </button>
          </div>
        </section>

        {/* 3. General & Notifications */}
        <section className="rounded-2xl border border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-prism-cyan">
              <Bell size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Appearance &amp; Notifications
              </h2>
              <p className="text-[11px] text-ink-muted">
                Theme, due-soon reminders, and quiet hours.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-subtle bg-canvas px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-ink">Theme</p>
              <p className="text-[11px] text-ink-muted">
                Switch between dark charcoal and light alabaster
              </p>
            </div>
            <button
              type="button"
              data-testid="settings-theme-toggle"
              onClick={() => void toggleTheme()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-prism-cyan"
            >
              {theme === 'dark' ? <Moon size={13} /> : <Sun size={13} />}
              <span>{theme === 'dark' ? 'Dark' : 'Light'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1 rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-[11px] text-ink-muted">
                Due-Soon (min)
              </span>
              <input
                type="number"
                min={5}
                max={120}
                value={settings.due_soon_minutes}
                onChange={(e) =>
                  void patchSettings({
                    due_soon_minutes: Number(e.target.value) || 15,
                  })
                }
                className="bg-transparent text-xs font-medium text-ink focus:outline-none"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl border border-subtle bg-canvas px-3 py-2">
              <span className="text-ink-secondary">Quiet Hours</span>
              <input
                type="checkbox"
                checked={settings.quiet_hours_enabled}
                onChange={(e) =>
                  void patchSettings({
                    quiet_hours_enabled: e.target.checked,
                  })
                }
                className="accent-prism-cyan"
              />
            </label>

            <div className="flex items-center gap-1.5 rounded-xl border border-subtle bg-canvas px-3 py-2 text-[11px] text-ink-secondary">
              <input
                type="time"
                value={settings.quiet_hours_start}
                onChange={(e) =>
                  void patchSettings({ quiet_hours_start: e.target.value })
                }
                className="bg-transparent text-ink focus:outline-none"
              />
              <span>–</span>
              <input
                type="time"
                value={settings.quiet_hours_end}
                onChange={(e) =>
                  void patchSettings({ quiet_hours_end: e.target.value })
                }
                className="bg-transparent text-ink focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* 4. Optional Cloud API Keys (Collapsed by Default for Local-Only Focus) */}
        <section className="rounded-2xl border border-subtle bg-surface p-4">
          <button
            type="button"
            data-testid="toggle-cloud-keys-btn"
            onClick={() => setCloudOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left"
          >
            <div className="flex items-center gap-2.5">
              <KeyRound size={16} className="text-ink-muted" />
              <div>
                <h2 className="text-xs font-semibold text-ink">
                  Advanced: Cloud API Keys (Optional)
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Not needed for offline Qwen 3.5 0.8B. Expand only if you want
                  cloud fallback later.
                </p>
              </div>
            </div>
            {cloudOpen ? (
              <ChevronDown size={15} className="text-ink-muted" />
            ) : (
              <ChevronRight size={15} className="text-ink-muted" />
            )}
          </button>

          {cloudOpen && (
            <div className="mt-4 space-y-2.5">
              {CLOUD_PROVIDERS.map((p) => {
                const configured =
                  status?.cloud_providers.find((c) => c.provider === p.id)
                    ?.configured ?? false;
                const draft = keyDrafts[p.id] ?? '';
                return (
                  <div
                    key={p.id}
                    className="flex items-center gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2"
                  >
                    <div className="w-28 shrink-0">
                      <span className="text-xs font-medium text-ink">
                        {p.label}
                      </span>
                      {configured && (
                        <span className="ml-1.5 inline-flex items-center text-[10px] text-emerald-400">
                          <CheckCircle2 size={10} />
                        </span>
                      )}
                    </div>
                    <input
                      type="password"
                      value={draft}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        configured ? '••••••••••••••••' : `Enter ${p.label} key`
                      }
                      className="min-w-0 flex-1 bg-transparent text-xs text-ink placeholder:text-ink-muted focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={!draft.trim()}
                      onClick={async () => {
                        await saveApiKey(p.id, draft);
                        setKeyDrafts((prev) => ({ ...prev, [p.id]: '' }));
                        flashSaved(`${p.label} key saved.`);
                      }}
                      className="rounded-lg bg-elevated px-2.5 py-1 text-[11px] font-medium text-ink hover:text-prism-cyan disabled:opacity-40"
                    >
                      Save
                    </button>
                    {configured && (
                      <button
                        type="button"
                        title={`Remove ${p.label} key`}
                        onClick={() => void removeApiKey(p.id)}
                        className="rounded-lg p-1 text-ink-muted hover:text-rose-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
