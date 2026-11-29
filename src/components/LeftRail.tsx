import {
  CheckSquare,
  FileText,
  Monitor,
  Moon,
  PanelRight,
  Settings,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import type { AppMode } from '../lib/types';
import { cn } from '../lib/utils';
import { LuminaLogo } from './LuminaLogo';

interface NavItemConfig {
  mode: AppMode;
  label: string;
  testId: string;
  Icon: typeof FileText;
}

const PRIMARY_NAV: NavItemConfig[] = [
  { mode: 'notes', label: 'Notes', testId: 'nav-notes', Icon: FileText },
  { mode: 'todo', label: 'To-Do', testId: 'nav-todo', Icon: CheckSquare },
  { mode: 'chat', label: 'AI Chat', testId: 'nav-chat', Icon: Sparkles },
];

export function LeftRail() {
  const activeMode = useAppStore((s) => s.activeMode);
  const setActiveMode = useAppStore((s) => s.setActiveMode);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const aiStatus = useAppStore((s) => s.aiStatus);
  const aiSlideOverOpen = useAppStore((s) => s.aiSlideOverOpen);
  const toggleAiSlideOver = useAppStore((s) => s.toggleAiSlideOver);

  return (
    <aside
      aria-label="Primary Navigation"
      className="w-16 shrink-0 bg-surface border-r border-subtle flex flex-col items-center py-3 gap-2 select-none"
    >
      <div className="mb-2 flex items-center justify-center">
        <LuminaLogo
          size={36}
          state={aiStatus}
          showSquircle
          data-testid="lumina-logo"
        />
      </div>

      <nav className="flex flex-col items-center gap-1.5 w-full px-1.5">
        {PRIMARY_NAV.map(({ mode, label, testId, Icon }) => {
          const isActive = activeMode === mode;
          return (
            <button
              key={mode}
              type="button"
              data-testid={testId}
              aria-label={label}
              aria-current={isActive ? 'page' : undefined}
              title={label}
              onClick={() => setActiveMode(mode)}
              className={cn(
                'relative w-full h-11 rounded-lg flex items-center justify-center transition-colors',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-prism-cyan',
                isActive
                  ? 'bg-elevated text-ink'
                  : 'text-ink-secondary hover:text-ink hover:bg-elevated/60',
              )}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full prism-gradient-bg"
                />
              )}
              <Icon size={20} strokeWidth={1.5} />
            </button>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-1.5 w-full px-1.5">
        <button
          type="button"
          data-testid="ai-panel-toggle"
          aria-label="Toggle AI Panel"
          aria-pressed={aiSlideOverOpen}
          title="Toggle AI Panel (Ctrl+J)"
          onClick={() => toggleAiSlideOver()}
          className={cn(
            'w-full h-10 rounded-lg flex items-center justify-center transition-colors',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-prism-cyan',
            aiSlideOverOpen
              ? 'bg-elevated text-prism-cyan'
              : 'text-ink-secondary hover:text-ink hover:bg-elevated/60',
          )}
        >
          <PanelRight size={19} strokeWidth={1.5} />
        </button>

        <button
          type="button"
          data-testid="theme-toggle"
          aria-label="Toggle theme"
          title={
            theme === 'system'
              ? 'Theme: System (click for Dark)'
              : theme === 'dark'
                ? 'Theme: Dark (click for Light)'
                : 'Theme: Light (click for System)'
          }
          onClick={() => void toggleTheme()}
          className="w-full h-10 rounded-lg flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-elevated/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-prism-cyan"
        >
          {theme === 'system' ? (
            <Monitor size={19} strokeWidth={1.5} />
          ) : theme === 'dark' ? (
            <Moon size={19} strokeWidth={1.5} />
          ) : (
            <Sun size={19} strokeWidth={1.5} />
          )}
        </button>

        <button
          type="button"
          data-testid="nav-settings"
          aria-label="Settings"
          aria-current={activeMode === 'settings' ? 'page' : undefined}
          title="Settings"
          onClick={() => setActiveMode('settings')}
          className={cn(
            'relative w-full h-10 rounded-lg flex items-center justify-center transition-colors',
            'focus:outline-none focus-visible:ring-2 focus-visible:ring-prism-cyan',
            activeMode === 'settings'
              ? 'bg-elevated text-ink'
              : 'text-ink-secondary hover:text-ink hover:bg-elevated/60',
          )}
        >
          {activeMode === 'settings' && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full prism-gradient-bg"
            />
          )}
          <Settings size={19} strokeWidth={1.5} />
        </button>
      </div>
    </aside>
  );
}
