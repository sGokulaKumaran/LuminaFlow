import { useEffect } from 'react';
import { CheckSquare, Settings, Sparkles } from 'lucide-react';
import { AiSlideOver } from './components/AiSlideOver';
import { CommandPalette } from './components/CommandPalette';
import { LeftRail } from './components/LeftRail';
import { LuminaLogo } from './components/LuminaLogo';
import { NotesWorkspace } from './features/notes/NotesWorkspace';
import { useAppStore } from './stores/useAppStore';

export function App() {
  const activeMode = useAppStore((s) => s.activeMode);
  const theme = useAppStore((s) => s.theme);
  const settings = useAppStore((s) => s.settings);
  const aiStatus = useAppStore((s) => s.aiStatus);
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const toggleCommandPalette = useAppStore((s) => s.toggleCommandPalette);
  const closeCommandPalette = useAppStore((s) => s.closeCommandPalette);
  const toggleAiSlideOver = useAppStore((s) => s.toggleAiSlideOver);
  const closeAiSlideOver = useAppStore((s) => s.closeAiSlideOver);

  useEffect(() => {
    void hydrateSettings();
  }, [hydrateSettings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key ?? '').toLowerCase();

      if (mod && key === 'k') {
        e.preventDefault();
        toggleCommandPalette();
        return;
      }

      if (mod && key === 'j') {
        e.preventDefault();
        toggleAiSlideOver();
        return;
      }

      if (key === 'escape') {
        const state = useAppStore.getState();
        if (state.commandPaletteOpen) {
          e.preventDefault();
          closeCommandPalette();
        } else if (state.aiSlideOverOpen) {
          e.preventDefault();
          closeAiSlideOver();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [
    toggleCommandPalette,
    toggleAiSlideOver,
    closeCommandPalette,
    closeAiSlideOver,
  ]);

  return (
    <div className="h-screen w-screen overflow-hidden bg-canvas text-ink flex">
      <LeftRail />

      <main className="min-w-0 flex-1 overflow-y-auto flex flex-col">
        {activeMode === 'notes' && (
          <section
            data-testid="workspace-notes"
            className="h-full flex-1 flex flex-col min-h-0 overflow-hidden"
          >
            <NotesWorkspace />
          </section>
        )}

        {activeMode === 'todo' && (
          <section
            data-testid="workspace-todo"
            className="h-full p-6 flex flex-col gap-4"
          >
            <header className="flex items-center justify-between border-b border-subtle pb-4">
              <div className="flex items-center gap-2.5">
                <CheckSquare
                  size={20}
                  strokeWidth={1.5}
                  className="text-prism-indigo"
                />
                <h1 className="text-lg font-semibold tracking-tight">To-Do</h1>
              </div>
              <span className="text-xs text-ink-muted">
                Tactical &amp; Strategic Planner
              </span>
            </header>
            <div className="flex-1 rounded-xl border border-subtle bg-surface p-6 flex flex-col justify-center items-center text-center gap-2">
              <p className="text-sm font-medium text-ink">
                Tactical Smart Views &amp; Strategic Goal Analytics
              </p>
              <p className="text-xs text-ink-secondary max-w-md">
                Tasks, subtasks, and strategic goal check-ins tables are ready.
                List, Kanban, and Visual Graph Suite arrive in Milestone M3.
              </p>
            </div>
          </section>
        )}

        {activeMode === 'chat' && (
          <section
            data-testid="workspace-chat"
            className="h-full p-6 flex flex-col items-center justify-center text-center gap-4"
          >
            <LuminaLogo
              size={88}
              state={aiStatus}
              showSquircle
              data-testid="chat-lumina-logo"
            />
            <div className="space-y-1.5 max-w-md">
              <h1 className="text-xl font-semibold tracking-tight prism-gradient-text">
                LuminaFlow AI
              </h1>
              <p className="text-sm text-ink-secondary">
                Zero-picker Hybrid Cloud + Local Auto-Router. Prompts are routed
                automatically by intent and provider health.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-subtle bg-surface text-xs text-ink-secondary">
              <Sparkles
                size={14}
                strokeWidth={1.5}
                className="text-prism-cyan"
              />
              <span>
                Mode:{' '}
                {settings.enable_only_local_models
                  ? 'Only Local Models'
                  : settings.enable_local_models
                    ? 'Hybrid (Cloud + Local)'
                    : 'Cloud Auto-Route'}
              </span>
            </div>
          </section>
        )}

        {activeMode === 'settings' && (
          <section
            data-testid="workspace-settings"
            className="h-full p-6 max-w-2xl flex flex-col gap-6"
          >
            <header className="flex items-center gap-2.5 border-b border-subtle pb-4">
              <Settings
                size={20}
                strokeWidth={1.5}
                className="text-prism-cyan"
              />
              <h1 className="text-lg font-semibold tracking-tight">Settings</h1>
            </header>

            <div className="rounded-xl border border-subtle bg-surface divide-y divide-subtle">
              <div className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-ink">Appearance</p>
                  <p className="text-xs text-ink-secondary">
                    Matte dark charcoal or crisp alabaster light mode
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleTheme()}
                  className="px-3 py-1.5 rounded-lg border border-strong bg-elevated text-xs font-medium text-ink hover:border-prism-cyan transition-colors"
                >
                  Current: {theme === 'dark' ? 'Dark' : 'Light'}
                </button>
              </div>

              <div className="p-4 grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-canvas border border-subtle">
                  <span className="text-ink-muted block">
                    Enable Local Models
                  </span>
                  <span className="text-ink font-medium mt-0.5 block">
                    {settings.enable_local_models ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-canvas border border-subtle">
                  <span className="text-ink-muted block">
                    Enable Only Local Models
                  </span>
                  <span className="text-ink font-medium mt-0.5 block">
                    {settings.enable_only_local_models ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-canvas border border-subtle">
                  <span className="text-ink-muted block">Due-Soon Alert</span>
                  <span className="text-ink font-medium mt-0.5 block">
                    {settings.due_soon_minutes} minutes before
                  </span>
                </div>
                <div className="p-3 rounded-lg bg-canvas border border-subtle">
                  <span className="text-ink-muted block">Quiet Hours</span>
                  <span className="text-ink font-medium mt-0.5 block">
                    {settings.quiet_hours_enabled
                      ? `${settings.quiet_hours_start} – ${settings.quiet_hours_end}`
                      : 'Disabled'}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      <AiSlideOver />
      <CommandPalette />
    </div>
  );
}

export default App;
