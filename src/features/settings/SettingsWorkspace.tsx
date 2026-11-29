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
  Monitor,
  Moon,
  Pencil,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AI_MANIFEST, API_PROVIDER_PRESETS } from '../../lib/aiManifest';
import { isTauriRuntime } from '../../lib/tauri';
import type {
  ExternalAiProviderDto,
  ExternalProviderKind,
  ThemeMode,
} from '../../lib/types';
import { useAiStore } from '../../stores/useAiStore';
import { useAppStore } from '../../stores/useAppStore';

export function SettingsWorkspace() {
  const status = useAiStore((s) => s.status);
  const externalProviders = useAiStore((s) => s.externalProviders);
  const selectedTarget = useAiStore((s) => s.selectedTarget);
  const cloudHealth = useAiStore((s) => s.cloudHealth);
  const connectionHealth = useAiStore((s) => s.connectionHealth);
  const installProgress = useAiStore((s) => s.installProgress);
  const error = useAiStore((s) => s.error);

  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const loadExternalProviders = useAiStore((s) => s.loadExternalProviders);
  const saveExternalProvider = useAiStore((s) => s.saveExternalProvider);
  const deleteExternalProvider = useAiStore((s) => s.deleteExternalProvider);
  const testExternalProvider = useAiStore((s) => s.testExternalProvider);
  const setSelectedTarget = useAiStore((s) => s.setSelectedTarget);
  const testLocalConnection = useAiStore((s) => s.testLocalConnection);
  const installDefaultLocalModel = useAiStore(
    (s) => s.installDefaultLocalModel,
  );
  const importLocalModel = useAiStore((s) => s.importLocalModel);
  const openModelsFolder = useAiStore((s) => s.openModelsFolder);

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const settings = useAppStore((s) => s.settings);
  const patchSettings = useAppStore((s) => s.patchSettings);

  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  // Unified "+ Add API Provider" form state
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [providerName, setProviderName] = useState('');
  const [providerKind, setProviderKind] =
    useState<ExternalProviderKind>('openai_compat');
  const [baseUrl, setBaseUrl] = useState('');
  const [modelId, setModelId] = useState('');
  const [apiKeyDraft, setApiKeyDraft] = useState('');

  useEffect(() => {
    void refreshStatus();
    void loadExternalProviders();
  }, [refreshStatus, loadExternalProviders]);

  const local = status?.local;
  // Require BOTH the runtime binary and the model file before hiding Download
  const builtinReady = Boolean(
    local?.binary_installed &&
      (local?.builtin_installed ?? local?.model_installed),
  );
  const customModels = local?.custom_models ?? [];

  const flashSaved = (msg: string) => {
    setSavedBanner(msg);
    setTimeout(() => setSavedBanner(null), 2600);
  };

  const resetForm = () => {
    setFormOpen(false);
    setEditingId(undefined);
    setProviderName('');
    setProviderKind('openai_compat');
    setBaseUrl('');
    setModelId('');
    setApiKeyDraft('');
  };

  const applyPreset = (presetId: string) => {
    const p = API_PROVIDER_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setProviderName(p.label === 'Custom OpenAI-Compatible' ? '' : p.label);
    setProviderKind(p.kind);
    setBaseUrl(p.baseUrl);
    setModelId(p.defaultModel);
  };

  const openEditProvider = (p: ExternalAiProviderDto) => {
    setEditingId(p.id);
    setProviderName(p.name);
    setProviderKind(p.kind);
    setBaseUrl(p.base_url);
    setModelId(p.model_id);
    setApiKeyDraft('');
    setFormOpen(true);
  };

  const handleSaveProvider = async () => {
    if (!providerName.trim() || !baseUrl.trim() || !modelId.trim()) return;
    await saveExternalProvider({
      id: editingId,
      name: providerName.trim(),
      kind: providerKind,
      base_url: baseUrl.trim(),
      model_id: modelId.trim(),
      api_key: apiKeyDraft.trim() || undefined,
    });
    flashSaved(editingId ? 'Provider updated.' : 'API provider added.');
    resetForm();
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

  const themeOptions: Array<{
    mode: ThemeMode;
    label: string;
    Icon: typeof Monitor;
  }> = [
    { mode: 'system', label: 'System', Icon: Monitor },
    { mode: 'dark', label: 'Dark', Icon: Moon },
    { mode: 'light', label: 'Light', Icon: Sun },
  ];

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
              Use built-in offline {AI_MANIFEST.brandName}, add any external API
              provider, or import a custom local model.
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

        {/* 1. Built-in LuminaFlow AI (Offline, Ultra-Minimal) */}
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
                builtinReady
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : 'bg-elevated text-ink-muted'
              }`}
            >
              {builtinReady ? 'Ready · Offline' : 'Not Downloaded'}
            </span>
          </div>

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

        {/* 2. Unified External APIs & Providers (OpenAI, Gemini, Anthropic, Ollama, Custom) */}
        <section
          data-testid="cloud-apis-section"
          className="rounded-2xl border border-subtle bg-surface p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-elevated text-prism-cyan">
                <Cloud size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">
                  External APIs &amp; Providers
                </h2>
                <p className="text-[11px] text-ink-muted">
                  Connect OpenAI, Gemini, Claude, OpenRouter, Groq, Ollama, LM
                  Studio, or any OpenAI-compatible API.
                </p>
              </div>
            </div>

            {!formOpen && (
              <button
                type="button"
                data-testid="add-api-provider-btn"
                onClick={() => {
                  resetForm();
                  setFormOpen(true);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
              >
                <Plus size={13} />
                <span>Add API Provider</span>
              </button>
            )}
          </div>

          {formOpen && (
            <div
              data-testid="add-api-provider-form"
              className="space-y-3 rounded-xl border border-prism-cyan/40 bg-canvas p-3.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">
                  {editingId ? 'Edit API Provider' : 'Add API Provider'}
                </span>
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-md p-1 text-ink-muted hover:text-ink"
                >
                  <X size={13} />
                </button>
              </div>

              {!editingId && (
                <div className="flex flex-wrap gap-1.5">
                  {API_PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`preset-btn-${preset.id}`}
                      onClick={() => applyPreset(preset.id)}
                      className="rounded-lg border border-subtle bg-surface px-2 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-ink-muted">Display Name</span>
                  <input
                    type="text"
                    data-testid="provider-name-input"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    placeholder="e.g. OpenAI GPT-4o-mini"
                    className="rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-prism-cyan focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-ink-muted">API Protocol</span>
                  <select
                    data-testid="provider-kind-select"
                    value={providerKind}
                    onChange={(e) =>
                      setProviderKind(e.target.value as ExternalProviderKind)
                    }
                    className="rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-prism-cyan focus:outline-none"
                  >
                    <option value="openai_compat">OpenAI-Compatible</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="anthropic">Anthropic Claude</option>
                  </select>
                </label>

                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[11px] text-ink-muted">Base URL</span>
                  <input
                    type="text"
                    data-testid="provider-url-input"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    className="rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-prism-cyan focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-ink-muted">Model ID</span>
                  <input
                    type="text"
                    data-testid="provider-model-input"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                    placeholder="gpt-4o-mini"
                    className="rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-prism-cyan focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] text-ink-muted">
                    API Key (optional for local servers)
                  </span>
                  <input
                    type="password"
                    data-testid="provider-key-input"
                    value={apiKeyDraft}
                    onChange={(e) => setApiKeyDraft(e.target.value)}
                    placeholder={
                      editingId
                        ? 'Leave blank to keep existing key'
                        : 'sk-... / AIza... / sk-ant-...'
                    }
                    className="rounded-lg border border-subtle bg-surface px-2.5 py-1.5 text-xs text-ink focus:border-prism-cyan focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-subtle px-3 py-1.5 text-xs text-ink-secondary hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="save-api-provider-btn"
                  disabled={
                    !providerName.trim() || !baseUrl.trim() || !modelId.trim()
                  }
                  onClick={() => void handleSaveProvider()}
                  className="rounded-lg bg-prism-indigo px-3.5 py-1.5 text-xs font-medium text-white hover:opacity-90 disabled:opacity-40"
                >
                  {editingId ? 'Save Changes' : 'Save Provider'}
                </button>
              </div>
            </div>
          )}

          {externalProviders.length > 0 ? (
            <div className="space-y-2">
              {externalProviders.map((p) => {
                const health = cloudHealth[p.id];
                const isSelected = selectedTarget.provider === p.id;
                return (
                  <div
                    key={p.id}
                    data-testid={`external-provider-row-${p.id}`}
                    className="space-y-2 rounded-xl border border-subtle bg-canvas p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-ink">
                            {p.name}
                          </span>
                          <span className="rounded-md bg-elevated px-1.5 py-0.5 text-[10px] text-ink-muted">
                            {p.model_id}
                          </span>
                          {p.has_api_key && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
                              <CheckCircle2 size={10} />
                              <span>Key saved</span>
                            </span>
                          )}
                          {isSelected && (
                            <span className="rounded-full bg-prism-indigo/20 px-2 py-0.5 text-[10px] font-medium text-prism-cyan">
                              Active
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-ink-muted">
                          {p.base_url}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {!isSelected && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTarget({
                                provider: p.id,
                                modelId: p.model_id,
                                label: p.name,
                              });
                              flashSaved(`Switched active model to ${p.name}.`);
                            }}
                            className="rounded-lg bg-prism-indigo px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
                          >
                            Use Now
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={testingId === p.id}
                          onClick={async () => {
                            setTestingId(p.id);
                            await testExternalProvider(p.id);
                            setTestingId(null);
                          }}
                          className="rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink disabled:opacity-50"
                        >
                          {testingId === p.id ? 'Testing...' : 'Test'}
                        </button>
                        <button
                          type="button"
                          title={`Edit ${p.name}`}
                          onClick={() => openEditProvider(p)}
                          className="rounded-lg p-1 text-ink-muted hover:text-ink"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          title={`Remove ${p.name}`}
                          onClick={async () => {
                            await deleteExternalProvider(p.id);
                            flashSaved(`Removed ${p.name}.`);
                          }}
                          className="rounded-lg p-1 text-ink-muted hover:text-rose-400"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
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
          ) : (
            !formOpen && (
              <p className="text-[11px] text-ink-muted">
                No external APIs added yet. Click <strong>Add API Provider</strong>{' '}
                to connect OpenAI, Gemini, Claude, Groq, Ollama, or any custom
                endpoint.
              </p>
            )
          )}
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

        {/* 4. Appearance & Notifications (with 3-Way System / Dark / Light Theme) */}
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

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle bg-canvas px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-ink">Theme</p>
              <p className="text-[11px] text-ink-muted">
                Follow your system theme or pick Dark / Light
              </p>
            </div>
            <div
              data-testid="settings-theme-selector"
              className="inline-flex rounded-lg border border-strong bg-surface p-0.5"
            >
              {themeOptions.map(({ mode, label, Icon }) => {
                const active = theme === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    data-testid={`settings-theme-${mode}`}
                    onClick={() => void setTheme(mode)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-prism-indigo text-white'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <Icon size={12} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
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
