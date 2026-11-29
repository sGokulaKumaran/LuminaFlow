import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { ChatWorkspace } from '../features/chat/ChatWorkspace';
import { useAppStore } from '../stores/useAppStore';
import { LuminaLogo } from './LuminaLogo';

export function AiSlideOver() {
  const aiSlideOverOpen = useAppStore((s) => s.aiSlideOverOpen);
  const closeAiSlideOver = useAppStore((s) => s.closeAiSlideOver);
  const activeMode = useAppStore((s) => s.activeMode);
  const aiStatus = useAppStore((s) => s.aiStatus);
  const settings = useAppStore((s) => s.settings);

  const routingModeLabel = settings.enable_only_local_models
    ? 'Only Local Models'
    : settings.enable_local_models
      ? 'Hybrid Auto-Route'
      : 'Cloud Auto-Route';

  return (
    <AnimatePresence>
      {aiSlideOverOpen && (
        <motion.aside
          key="ai-slide-over"
          data-testid="ai-slide-over"
          role="complementary"
          aria-label="AI Assistant Panel"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="w-[320px] lg:w-[360px] shrink-0 border-l border-subtle bg-surface flex flex-col h-full"
        >
          <header className="px-4 py-3 border-b border-subtle flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <LuminaLogo
                size={26}
                state={aiStatus}
                showSquircle
                data-testid="ai-panel-lumina-logo"
              />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink truncate">
                  Lumina Assistant
                </h2>
                <p className="text-[11px] text-ink-muted uppercase tracking-wider">
                  Context: {activeMode}
                </p>
              </div>
            </div>
            <button
              type="button"
              data-testid="ai-slide-over-close"
              aria-label="Close AI Panel"
              onClick={closeAiSlideOver}
              className="p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-elevated transition-colors"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </header>

          <div className="flex-1 min-h-0 flex flex-col">
            <ChatWorkspace compact />
          </div>

          <footer className="p-3 border-t border-subtle">
            <div className="rounded-lg border border-subtle bg-canvas px-3 py-2 flex items-center justify-between text-xs text-ink-muted">
              <span>Press Ctrl+J to toggle</span>
              <span className="text-ink-secondary font-medium">
                {routingModeLabel}
              </span>
            </div>
          </footer>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
