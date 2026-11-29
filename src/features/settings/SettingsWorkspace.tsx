import { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  Activity,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Moon,
  Play,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AI_MANIFEST, CLOUD_PROVIDER_CATALOG } from '../../lib/aiManifest';
import { isTauriRuntime } from '../../lib/tauri';
import { useAiStore } from '../../stores/useAiStore';
import { useAppStore } from '../../stores/useAppStore';

export function SettingsWorkspace() {
  const status = useAiStore((s) => s.status);
  const selectedTarget = useAiStore((s) => s.selectedTarget);
  const cloudModels = useAiStore((s) => s.cloudModels);
  const cloudHealth = useAiStore((s) => s.cloudHealth);
  const connectionHealth = useAiStore((s) => s.connectionHealth);
  const installProgress = useAiStore((s) => s.installProgress);
  const error = useAiStore((s) => s.error);

  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const setSelectedTarget = useAiStore((s) => s.setSelectedTarget);
  const setCloudModel = useAiStore((s) => s.setCloudModel);
  const testCloudProvider = useAiStore((s) => s.testCloudProvider);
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

  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [keyDrafts, setKeyDrafts] = useState<Record<string, string>>({});
  const [testingProvider, setTestingProvider] = useState<string | null>(null);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const local = status?.local;
  const builtinReady = Boolean(
    local?.builtin_installed ?? (local?.binary_installed && local?.model_installed),
  );
  const customModels = local?.custom_models ?? [];

  const flashSaved = (msg: string) => {
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(null), 2600);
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
      flashSaved('Imported custom local model.');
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
              Settings &amp; AI Models
            </h1>
            <p className="text-xs text-ink-muted">
              Use built-in offline {AI_MANIFEST.brandName}, connect your own
              Cloud APIs, or import a custom local model.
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

        {/* 1. Built-in LuminaFlow AI (Offline) */}
        <section
          data-testid="luminaflow-builtin-card"
          className="rounded-2xl border border-subtle bg-surface p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-prism-indigo/15 text-prism-cyan">
                <Sparkles size={19} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  {AI_MANIFEST.brandName}
                </h2>
                <p className="text-[11px] text-ink-muted">
                  {AI_MANIFEST.tagline}
                </p>
              </div>
            </div>

            <span
              data-testid="local-ai-status-badge"
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                local?.server_running
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : builtinReady
                    ? 'bg-amber-500/15 text-amber-400'
                    : 'bg-elevated text-ink-muted'
              }`}
            >
              {local?.server_running
                ? 'Ready · Offline'
                : builtinReady
                  ? 'Downloaded'
                  : 'Not Downloaded'}
            </span>
          </div>

          {/* Model Specs & Advantages */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
            <div className="flex items-start gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2.5">
              <HardDrive size={14} className="mt-0.5 shrink-0 text-prism-cyan" />
              <div>
                <div className="font-medium text-ink">
                  Lightweight Size: {AI_MANIFEST.sizeLabel}
                </div>
                <div className="text-ink-muted">{AI_MANIFEST.requirements}</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-subtle bg-canvas px-3 py-2.5">
              <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-400" />
              <div>
                <div className="font-medium text-ink">100% Private &amp; Offline</div>
                <div className="text-ink-muted">
                  Your notes never leave your computer — zero API fees.
                </div>
              </div>
            </div>
          </div>

          <ul className="space-y-1.5 rounded-xl border border-subtle bg-canvas/70 px-3.5 py-2.5 text-[11px] text-ink-secondary">
            {AI_MANIFEST.strengths.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <Check size={12} className="shrink-0 text-prism-cyan" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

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

          <div className="flex flex-wrap items-center gap-2">
            {!builtinReady && (
              <button
                type="button"
                data-testid="download-luminaflow-btn"
                disabled={Boolean(installProgress)}
                onClick={() => void installDefaultLocalModel()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-4 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                <Download size={14} />
                <span>Download {AI_MANIFEST.brandName}</span>
              </button>
            )}

            {builtinReady && (
              <>
                {selectedTarget.provider !== 'luminaflow' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTarget({
                        provider: 'luminaflow',
                        label: AI_MANIFEST.brandName,
                      });
                      flashSaved(`Switched active model to ${AI_MANIFEST.brandName}.`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90"
                  >
                    <Sparkles size={12} />
                    <span>Use {AI_MANIFEST.brandName}</span>
                  </button>
                )}

                {local?.server_running ? (
                  <button
                    type="button"
                    data-testid="stop-local-ai-btn"
                    onClick={() => void stopLocalServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-elevated px-3 py-1.5 text-xs font-medium text-ink"
                  >
                    <Square size={12} />
                    <span>Pause Engine</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="start-local-ai-btn"
                    onClick={() => void startLocalServer()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white"
                  >
                    <Play size={12} />
                    <span>Start Engine</span>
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
          </div>
        </section>

        {/* 2. Cloud API Models (Gemini, OpenRouter, NVIDIA NIM, Grok) */}
        <section
          data-testid="cloud-apis-section"
          className="rounded-2xl border border-subtle bg-surface p-5 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-prism-cyan">
              <Cloud size={18} />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Cloud API Models
              </h2>
              <p className="text-[11px] text-ink-muted">
                Add your own API keys to switch between {AI_MANIFEST.brandName}{' '}
                and cloud models right from Chat or Notes.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            {CLOUD_PROVIDER_CATALOG.map((p) => {
              const configured =
                status?.cloud_providers.find((c) => c.provider === p.id)
                  ?.configured ?? false;
              const draft = keyDrafts[p.id] ?? '';
              const modelId = cloudModels[p.id] ?? p.defaultModel;
              const health = cloudHealth[p.id];
              const isSelected = selectedTarget.provider === p.id;

              return (
                <div
                  key={p.id}
                  data-testid={`cloud-provider-row-${p.id}`}
                  className="space-y-2 rounded-xl border border-subtle bg-canvas p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {p.label}
                      </span>
                      {configured && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                          <CheckCircle2 size={10} />
                          <span>Configured</span>
                        </span>
                      )}
                      {isSelected && (
                        <span className="rounded-full bg-prism-indigo/20 px-2 py-0.5 text-[10px] font-medium text-prism-cyan">
                          Active
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {configured && !isSelected && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTarget({
                              provider: p.id,
                              modelId,
                              label: p.label,
                            });
                            flashSaved(`Switched active model to ${p.label}.`);
                          }}
                          className="rounded-lg bg-prism-indigo px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
                        >
                          Use Now
                        </button>
                      )}
                      {configured && (
                        <button
                          type="button"
                          disabled={testingProvider === p.id}
                          onClick={async () => {
                            setTestingProvider(p.id);
                            await testCloudProvider(p.id);
                            setTestingProvider(null);
                          }}
                          className="rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink disabled:opacity-50"
                        >
                          {testingProvider === p.id ? 'Testing...' : 'Test'}
                        </button>
                      )}
                      {configured && (
                        <button
                          type="button"
                          title={`Remove ${p.label} key`}
                          onClick={async () => {
                            await removeApiKey(p.id);
                            if (selectedTarget.provider === p.id) {
                              setSelectedTarget({
                                provider: 'luminaflow',
                                label: AI_MANIFEST.brandName,
                              });
                            }
                            flashSaved(`${p.label} key removed.`);
                          }}
                          className="rounded-lg p-1 text-ink-muted hover:text-rose-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="password"
                      data-testid={`cloud-key-input-${p.id}`}
                      value={draft}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        configured
                          ? '•••••••••••••••• (enter new key to replace)'
                          : `API Key (${p.placeholder})`
                      }
                      className="sm:col-span-6 rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
                    />
                    <input
                      type="text"
                      data-testid={`cloud-model-input-${p.id}`}
                      value={modelId}
                      onChange={(e) => setCloudModel(p.id, e.target.value)}
                      placeholder={p.defaultModel}
                      className="sm:col-span-4 rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-prism-cyan focus:outline-none"
                    />
                    <button
                      type="button"
                      data-testid={`cloud-save-btn-${p.id}`}
                      disabled={!draft.trim()}
                      onClick={async () => {
                        await saveApiKey(p.id, draft);
                        setKeyDrafts((prev) => ({ ...prev, [p.id]: '' }));
                        flashSaved(`${p.label} API key saved.`);
                      }}
                      className="sm:col-span-2 rounded-lg bg-elevated px-2.5 py-1.5 text-[11px] font-medium text-ink hover:text-prism-cyan disabled:opacity-40"
                    >
                      Save Key
                    </button>
                  </div>

                  {health && (
                    <div
                      className={`rounded-lg px-2.5 py-1 text-[11px] ${
                        health.healthy
                          ? 'bg-emerald-500/10 text-emerald-300'
                          : 'bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      {health.message}
                      {health.healthy ? ` (${health.latency_ms}ms)` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Custom Local Models (Optional Bring-Your-Own GGUF) */}
        <section className="rounded-2xl border border-subtle bg-surface p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-prism-cyan">
                <Cpu size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  Custom Local Models (Optional)
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Bring your own `.gguf` model file to run offline alongside{' '}
                  {AI_MANIFEST.brandName}.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="import-custom-gguf-btn"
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
                <span>Folder</span>
              </button>
            </div>
          </div>

          {customModels.length > 0 ? (
            <div className="space-y-1.5">
              {customModels.map((fname) => {
                const label = fname.replace(/\.gguf$/i, '');
                const isSelected =
                  selectedTarget.provider === 'local_custom' &&
                  selectedTarget.modelId === fname;
                return (
                  <div
                    key={fname}
                    className="flex items-center justify-between rounded-xl border border-subtle bg-canvas px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-ink">
                      {label}
                    </span>
                    {isSelected ? (
                      <span className="rounded-full bg-prism-indigo/20 px-2.5 py-0.5 text-[10px] font-medium text-prism-cyan">
                        Active
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedTarget({
                            provider: 'local_custom',
                            modelId: fname,
                            label,
                          });
                          flashSaved(`Switched active model to ${label}.`);
                        }}
                        className="rounded-lg bg-elevated px-2.5 py-1 text-[11px] font-medium text-ink hover:text-prism-cyan"
                      >
                        Use Now
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-ink-muted">
              No custom local models imported yet.
            </p>
          )}
        </section>

        {/* 4. Appearance & Notifications */}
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
      </div>
    </div>
  );
}
