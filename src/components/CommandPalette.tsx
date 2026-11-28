import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckSquare,
  FileText,
  PanelRight,
  Search,
  Settings,
  Sparkles,
  SunMoon,
} from 'lucide-react';
import { useAppStore } from '../stores/useAppStore';
import { cn } from '../lib/utils';

interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  keywords: string;
  shortcut?: string;
  Icon: typeof FileText;
  run: () => void;
}

export function CommandPalette() {
  const open = useAppStore((s) => s.commandPaletteOpen);
  const close = useAppStore((s) => s.closeCommandPalette);
  const setActiveMode = useAppStore((s) => s.setActiveMode);
  const toggleAiSlideOver = useAppStore((s) => s.toggleAiSlideOver);
  const toggleTheme = useAppStore((s) => s.toggleTheme);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<PaletteCommand[]>(
    () => [
      {
        id: 'switch-notes',
        label: 'Switch to Notes',
        category: 'Navigation',
        keywords: 'onenote pages notebooks markdown',
        Icon: FileText,
        run: () => setActiveMode('notes'),
      },
      {
        id: 'switch-todo',
        label: 'Switch to To-Do',
        category: 'Navigation',
        keywords: 'tasks tactical strategic goals kanban',
        Icon: CheckSquare,
        run: () => setActiveMode('todo'),
      },
      {
        id: 'switch-chat',
        label: 'Switch to AI Chat',
        category: 'Navigation',
        keywords: 'assistant ai router conversation',
        Icon: Sparkles,
        run: () => setActiveMode('chat'),
      },
      {
        id: 'open-settings',
        label: 'Open Settings',
        category: 'Navigation',
        keywords: 'preferences keyring local models quiet hours',
        Icon: Settings,
        run: () => setActiveMode('settings'),
      },
      {
        id: 'toggle-ai-panel',
        label: 'Toggle AI Panel',
        category: 'Workspace',
        keywords: 'sidekick drawer slide over assistant',
        shortcut: 'Ctrl+J',
        Icon: PanelRight,
        run: () => toggleAiSlideOver(),
      },
      {
        id: 'toggle-theme',
        label: 'Toggle Theme',
        category: 'Appearance',
        keywords: 'dark light theme appearance charcoal alabaster',
        Icon: SunMoon,
        run: () => {
          void toggleTheme();
        },
      },
    ],
    [setActiveMode, toggleAiSlideOver, toggleTheme],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.category.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q),
    );
  }, [commands, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [open]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(0);
    }
  }, [filtered.length, selectedIndex]);

  const executeCommand = (cmd: PaletteCommand | undefined) => {
    if (!cmd) return;
    cmd.run();
    close();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="command-palette-backdrop"
          data-testid="command-palette"
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={close}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-start justify-center pt-24 px-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -8 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-xl border border-strong bg-surface shadow-prism overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-3.5 py-3 border-b border-subtle">
              <Search size={17} strokeWidth={1.5} className="text-ink-muted" />
              <input
                ref={inputRef}
                data-testid="command-palette-input"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSelectedIndex((prev) =>
                      filtered.length === 0 ? 0 : (prev + 1) % filtered.length,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSelectedIndex((prev) =>
                      filtered.length === 0
                        ? 0
                        : (prev - 1 + filtered.length) % filtered.length,
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    executeCommand(filtered[selectedIndex]);
                  }
                }}
                placeholder="Type a command or jump to a view..."
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <kbd className="text-[11px] px-1.5 py-0.5 rounded bg-elevated text-ink-muted border border-subtle">
                ESC
              </kbd>
            </div>

            <div className="max-h-72 overflow-y-auto py-1.5">
              {filtered.length === 0 ? (
                <div className="px-4 py-6 text-center text-sm text-ink-muted">
                  No matching commands for &ldquo;{query}&rdquo;
                </div>
              ) : (
                filtered.map((cmd, idx) => {
                  const Icon = cmd.Icon;
                  const active = idx === selectedIndex;
                  return (
                    <button
                      key={cmd.id}
                      type="button"
                      data-testid={`command-item-${cmd.id}`}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => executeCommand(cmd)}
                      className={cn(
                        'w-full px-3.5 py-2.5 flex items-center justify-between text-left text-sm transition-colors',
                        active
                          ? 'bg-elevated text-ink'
                          : 'text-ink-secondary hover:bg-elevated/60 hover:text-ink',
                      )}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          size={16}
                          strokeWidth={1.5}
                          className={active ? 'text-prism-cyan' : 'text-ink-muted'}
                        />
                        <span>{cmd.label}</span>
                      </span>
                      <span className="flex items-center gap-2 text-xs text-ink-muted">
                        <span>{cmd.category}</span>
                        {cmd.shortcut && (
                          <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-subtle text-[11px]">
                            {cmd.shortcut}
                          </kbd>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
