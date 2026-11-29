import { useEffect } from 'react';
import { AiSlideOver } from './components/AiSlideOver';
import { CommandPalette } from './components/CommandPalette';
import { LeftRail } from './components/LeftRail';
import { NotesWorkspace } from './features/notes/NotesWorkspace';
import { ChatWorkspace } from './features/chat/ChatWorkspace';
import { SettingsWorkspace } from './features/settings/SettingsWorkspace';
import { TodoWorkspace } from './features/todo/TodoWorkspace';
import { useAppStore } from './stores/useAppStore';

export function App() {
  const activeMode = useAppStore((s) => s.activeMode);
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);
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
            className="h-full flex-1 flex flex-col min-h-0 overflow-hidden"
          >
            <TodoWorkspace />
          </section>
        )}

        {activeMode === 'chat' && (
          <section
            data-testid="workspace-chat"
            className="h-full flex flex-col min-h-0"
          >
            <ChatWorkspace />
          </section>
        )}

        {activeMode === 'settings' && (
          <section
            data-testid="workspace-settings"
            className="h-full flex flex-col min-h-0"
          >
            <SettingsWorkspace />
          </section>
        )}
      </main>

      <AiSlideOver />
      <CommandPalette />
    </div>
  );
}

export default App;
