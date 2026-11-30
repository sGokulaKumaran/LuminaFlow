import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Cpu,
  FileText,
  ListTodo,
  Paperclip,
  Settings,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { LuminaLogo } from '../../components/LuminaLogo';
import { useDismissablePopover } from '../../hooks/useDismissablePopover';
import { AI_MANIFEST } from '../../lib/aiManifest';
import { aiPrewarmLocal } from '../../lib/tauri';
import { useAiStore } from '../../stores/useAiStore';
import { useAppStore } from '../../stores/useAppStore';
import { useNotesStore } from '../../stores/useNotesStore';
import { MarkdownMessage } from './MarkdownMessage';

export interface ChatWorkspaceProps {
  compact?: boolean;
}

export function ChatWorkspace({ compact = false }: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const [attachNote, setAttachNote] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [insertedMsgIds, setInsertedMsgIds] = useState<Record<string, boolean>>(
    {},
  );
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  useDismissablePopover(modelMenuOpen, () => setModelMenuOpen(false), modelMenuRef);

  const messages = useAiStore((s) => s.messages);
  const isStreaming = useAiStore((s) => s.isStreaming);
  const status = useAiStore((s) => s.status);
  const externalProviders = useAiStore((s) => s.externalProviders);
  const selectedTarget = useAiStore((s) => s.selectedTarget);
  const setSelectedTarget = useAiStore((s) => s.setSelectedTarget);
  const refreshStatus = useAiStore((s) => s.refreshStatus);
  const loadExternalProviders = useAiStore((s) => s.loadExternalProviders);
  const error = useAiStore((s) => s.error);
  const sendMessage = useAiStore((s) => s.sendMessage);
  const stopStreaming = useAiStore((s) => s.stopStreaming);
  const clearMessages = useAiStore((s) => s.clearMessages);
  const applyActionProposal = useAiStore((s) => s.applyActionProposal);
  const insertTextIntoActiveNote = useAiStore(
    (s) => s.insertTextIntoActiveNote,
  );

  const aiStatus = useAppStore((s) => s.aiStatus);
  const settings = useAppStore((s) => s.settings);
  const setActiveMode = useAppStore((s) => s.setActiveMode);
  const activePage = useNotesStore((s) => s.activePage);
  const aiBusyOutsideChat = aiStatus !== 'idle' && !isStreaming;

  useEffect(() => {
    if (!status) {
      void refreshStatus();
    }
    void loadExternalProviders();
  }, [status, refreshStatus, loadExternalProviders]);

  useEffect(() => {
    if (
      selectedTarget.provider === 'luminaflow' ||
      selectedTarget.provider === 'local_custom'
    ) {
      void aiPrewarmLocal(
        selectedTarget.provider,
        selectedTarget.modelId,
        settings.llama_server_port,
      ).catch(() => {});
    }
  }, [
    selectedTarget.provider,
    selectedTarget.modelId,
    settings.llama_server_port,
  ]);

  const builtinReady = Boolean(
    status?.local.binary_installed &&
      (status.local.builtin_installed ?? status.local.model_installed),
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, isStreaming]);

  const handleSubmit = async (overrideText?: string, forceAttach = false) => {
    const text = (overrideText ?? input).trim();
    if (!text || isStreaming || aiBusyOutsideChat) return;
    if (!overrideText) setInput('');
    const shouldAttach = forceAttach || attachNote;
    const ctx =
      shouldAttach && activePage
        ? `Active Note "${activePage.title || 'Untitled Page'}":\n${activePage.plain_text}`
        : undefined;
    await sendMessage(text, ctx);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1800);
    } catch {
      // ignore clipboard errors in non-secure contexts
    }
  };

  return (
    <div
      data-testid="chat-workspace"
      className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas"
    >
      {!compact && (
        <header className="flex items-center justify-between border-b border-subtle bg-surface/60 px-6 py-3 backdrop-blur-sm">
          <div className="flex items-center gap-2.5">
            <LuminaLogo size={26} state={aiStatus} showSquircle />
            <div>
              <h1 className="text-sm font-semibold text-ink">LuminaFlow</h1>
              <p className="text-[11px] text-ink-muted">
                {selectedTarget.provider === 'luminaflow'
                  ? `${AI_MANIFEST.brandName} · Offline & Private`
                  : selectedTarget.provider === 'local_custom'
                    ? `${selectedTarget.label} · Custom Local`
                    : `${selectedTarget.label} · Cloud API`}
              </p>
            </div>
          </div>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearMessages}
              title="Clear chat"
              className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-canvas px-2.5 py-1 text-xs text-ink-secondary hover:border-strong hover:text-ink transition-colors"
            >
              <Trash2 size={13} />
              <span>New Chat</span>
            </button>
          )}
        </header>
      )}

      {/* Messages Feed */}
      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-4 py-6">
        <div className={`mx-auto w-full min-w-0 ${compact ? '' : 'max-w-3xl'} space-y-5`}>
          {messages.length === 0 ? (
            <div className="flex min-h-[55vh] flex-col items-center justify-center text-center px-4 gap-4">
              <LuminaLogo
                size={64}
                state={aiStatus}
                showSquircle
                data-testid="chat-lumina-logo"
              />
              <div className="space-y-1.5">
                <h2 className="text-base font-semibold tracking-tight text-ink">
                  How can LuminaFlow help today?
                </h2>
                <p className="max-w-md text-xs leading-relaxed text-ink-muted">
                  Chat privately offline, structure messy notes into clean
                  outlines, plan your day, or turn ideas into To-Dos.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1 max-w-lg">
                {activePage && activePage.plain_text.trim() && (
                  <button
                    type="button"
                    disabled={isStreaming || aiBusyOutsideChat}
                    onClick={() =>
                      void handleSubmit(
                        `Structure and clean up my active note "${activePage.title || 'Untitled Page'}" into clear headings, bullet points, and checklists.`,
                        true,
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-prism-cyan/40 bg-prism-indigo/15 px-3.5 py-1.5 text-xs font-medium text-ink hover:border-prism-cyan disabled:opacity-50 transition-colors"
                  >
                    <Sparkles size={12} className="text-prism-cyan" />
                    <span>Structure &ldquo;{activePage.title || 'Active Note'}&rdquo;</span>
                  </button>
                )}
                {[
                  'Structure my messy notes into headings & checklists',
                  'Help me plan my day step by step',
                  'Create a To-Do to review my notes tonight',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => setInput(prompt)}
                    className="rounded-full border border-subtle bg-surface px-3.5 py-1.5 text-xs text-ink-secondary hover:border-prism-cyan hover:text-ink transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex min-w-0 max-w-full gap-3 ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="mt-0.5 shrink-0">
                    <LuminaLogo
                      size={24}
                      state={
                        isStreaming &&
                        msg.id === messages[messages.length - 1]?.id
                          ? 'streaming'
                          : 'idle'
                      }
                      showSquircle
                    />
                  </div>
                )}

                <div
                  className={`flex min-w-0 flex-col ${
                    msg.role === 'user'
                      ? 'items-end max-w-[78%]'
                      : `items-start min-w-0 ${compact ? 'max-w-[calc(100%-36px)]' : 'max-w-[85%]'}`
                  }`}
                >
                  <div
                    className={`max-w-full min-w-0 break-words [overflow-wrap:anywhere] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-prism-indigo text-white shadow-sm whitespace-pre-wrap'
                        : 'border border-subtle bg-surface text-ink shadow-sm'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      msg.content
                    ) : msg.content ? (
                      <MarkdownMessage content={msg.content} />
                    ) : msg.actions && msg.actions.length > 0 ? (
                      <span className="text-ink-secondary">
                        Ready — click below to apply:
                      </span>
                    ) : isStreaming &&
                      msg.id === messages[messages.length - 1]?.id ? (
                      <span className="inline-flex items-center gap-1.5 text-ink-muted animate-pulse">
                        <Sparkles size={12} className="text-prism-cyan" />
                        <span>LuminaFlow is thinking...</span>
                      </span>
                    ) : (
                      <span className="text-ink-muted">Stopped.</span>
                    )}
                  </div>

                  {/* Action Proposals (Create To-Do / Create Note) */}
                  {msg.actions && msg.actions.length > 0 && (
                    <div className="mt-2 flex max-w-full flex-wrap gap-2">
                      {msg.actions.map((act) => (
                        <button
                          key={act.id}
                          type="button"
                          disabled={act.applied}
                          onClick={() =>
                            void applyActionProposal(msg.id, act.id)
                          }
                          className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-strong bg-elevated px-3 py-1.5 text-[11px] font-medium text-ink hover:border-prism-cyan disabled:opacity-50 transition-colors"
                        >
                          {act.applied ? (
                            <Check size={12} className="shrink-0 text-emerald-400" />
                          ) : act.kind === 'create_todo' ? (
                            <ListTodo size={12} className="shrink-0 text-prism-cyan" />
                          ) : (
                            <FileText size={12} className="shrink-0 text-prism-cyan" />
                          )}
                          <span className="truncate">
                            {act.applied
                              ? `Added: ${act.title}`
                              : act.kind === 'create_todo'
                                ? `Create To-Do: ${act.title}`
                                : `Create Note: ${act.title}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Footer utilities on assistant messages */}
                  {msg.role === 'assistant' && msg.content && !isStreaming && (
                    <div className="mt-1.5 flex max-w-full flex-wrap items-center gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-ink-muted hover:bg-elevated hover:text-ink transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <Check size={11} className="text-emerald-400" />
                        ) : (
                          <Copy size={11} />
                        )}
                        <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                      </button>

                      {activePage && (
                        <button
                          type="button"
                          data-testid="chat-insert-into-note-btn"
                          disabled={insertedMsgIds[msg.id]}
                          onClick={async () => {
                            const ok = await insertTextIntoActiveNote(
                              msg.content,
                            );
                            if (ok) {
                              setInsertedMsgIds((prev) => ({
                                ...prev,
                                [msg.id]: true,
                              }));
                            }
                          }}
                          className="inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-ink-muted hover:bg-elevated hover:text-ink disabled:opacity-50 transition-colors"
                        >
                          {insertedMsgIds[msg.id] ? (
                            <Check size={11} className="shrink-0 text-emerald-400" />
                          ) : (
                            <FileText size={11} className="shrink-0 text-prism-cyan" />
                          )}
                          <span className="truncate">
                            {insertedMsgIds[msg.id]
                              ? 'Inserted into Note'
                              : `Insert into "${activePage.title || 'Untitled Page'}"`}
                          </span>
                        </button>
                      )}

                      {msg.provider && (
                        <span className="text-[10px] text-ink-muted/70">
                          · {msg.provider}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {error && (
        <div
          className={`mx-auto mb-2 w-full ${compact ? 'px-3' : 'max-w-3xl px-4'}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300">
            <span>{error}</span>
            {selectedTarget.provider !== 'luminaflow' && (
              <button
                type="button"
                data-testid="fallback-to-luminaflow-btn"
                onClick={() =>
                  setSelectedTarget({
                    provider: 'luminaflow',
                    label: AI_MANIFEST.brandName,
                  })
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-prism-indigo px-2.5 py-1 text-[11px] font-medium text-white hover:opacity-90"
              >
                <Sparkles size={11} />
                <span>Switch to {AI_MANIFEST.brandName} (Offline)</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Adaptive Pill Composer */}
      <div className={`p-3 ${compact ? '' : 'pb-5'}`}>
        <div
          className={`mx-auto w-full ${compact ? '' : 'max-w-3xl'} rounded-2xl border border-strong bg-surface p-2.5 shadow-xl focus-within:border-prism-cyan/70 transition-colors`}
        >
          <textarea
            data-testid="chat-composer-input"
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="Message LuminaFlow or paste messy notes to structure... (Enter to send)"
            className="w-full resize-none bg-transparent px-2 py-1 text-xs text-ink placeholder:text-ink-muted focus:outline-none"
          />

          <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title={
                  activePage
                    ? `Attach active note (${activePage.title})`
                    : 'No active note to attach'
                }
                disabled={!activePage}
                onClick={() => setAttachNote((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] transition-colors ${
                  attachNote
                    ? 'bg-prism-indigo/20 text-prism-cyan'
                    : 'text-ink-muted hover:bg-elevated hover:text-ink'
                } disabled:opacity-40`}
              >
                <Paperclip size={12} />
                <span>{attachNote ? 'Note Attached' : 'Attach Note'}</span>
              </button>

              <div ref={modelMenuRef} className="relative">
                <button
                  type="button"
                  data-testid="chat-model-switcher-btn"
                  onClick={() => setModelMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-subtle bg-elevated px-2.5 py-1 text-[11px] font-medium text-ink hover:border-prism-cyan/60 transition-colors"
                >
                  {selectedTarget.provider === 'luminaflow' ? (
                    <Sparkles size={12} className="text-prism-cyan" />
                  ) : selectedTarget.provider === 'local_custom' ? (
                    <Cpu size={12} className="text-prism-cyan" />
                  ) : (
                    <Cloud size={12} className="text-prism-cyan" />
                  )}
                  <span className="max-w-[140px] truncate">
                    {selectedTarget.label}
                  </span>
                  <ChevronDown size={11} className="text-ink-muted" />
                </button>

                {modelMenuOpen && (
                  <div
                    data-testid="chat-model-switcher-menu"
                    className="absolute bottom-full left-0 z-50 mb-2 w-64 rounded-xl border border-strong bg-surface p-1.5 shadow-2xl"
                  >
                    <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      Built-in · Offline
                    </div>
                    <button
                      type="button"
                      data-testid="select-model-luminaflow"
                      onClick={() => {
                        setSelectedTarget({
                          provider: 'luminaflow',
                          label: AI_MANIFEST.brandName,
                        });
                        setModelMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                        selectedTarget.provider === 'luminaflow'
                          ? 'bg-prism-indigo/15 text-prism-cyan font-medium'
                          : 'text-ink hover:bg-elevated'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <Sparkles size={12} />
                        <span>{AI_MANIFEST.brandName}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px]">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            builtinReady ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                        />
                        <span
                          className={
                            builtinReady ? 'text-emerald-400' : 'text-amber-400'
                          }
                        >
                          {builtinReady ? 'Ready' : 'Not Downloaded'}
                        </span>
                      </span>
                    </button>

                    <div className="mt-1.5 border-t border-subtle px-2 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      External APIs
                    </div>
                    {externalProviders.length > 0 ? (
                      externalProviders.map((p) => {
                        const isActive = selectedTarget.provider === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            data-testid={`select-model-${p.id}`}
                            onClick={() => {
                              setSelectedTarget({
                                provider: p.id,
                                modelId: p.model_id,
                                label: p.name,
                              });
                              setModelMenuOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                              isActive
                                ? 'bg-prism-indigo/15 text-prism-cyan font-medium'
                                : 'text-ink hover:bg-elevated'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <Cloud size={12} className="shrink-0" />
                              <span className="truncate">{p.name}</span>
                            </span>
                            <span className="ml-2 shrink-0 text-[10px] text-emerald-400">
                              API
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <button
                        type="button"
                        data-testid="switcher-add-api-btn"
                        onClick={() => {
                          setModelMenuOpen(false);
                          setActiveMode('settings');
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[11px] text-ink-muted hover:bg-elevated hover:text-ink"
                      >
                        <span>+ Add API provider in Settings</span>
                      </button>
                    )}

                    {(status?.local.custom_models?.length ?? 0) > 0 && (
                      <>
                        <div className="mt-1.5 border-t border-subtle px-2 pt-1.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Custom Local Models
                        </div>
                        {status!.local.custom_models!.map((fname) => {
                          const label = fname.replace(/\.gguf$/i, '');
                          const isActive =
                            selectedTarget.provider === 'local_custom' &&
                            selectedTarget.modelId === fname;
                          return (
                            <button
                              key={fname}
                              type="button"
                              onClick={() => {
                                setSelectedTarget({
                                  provider: 'local_custom',
                                  modelId: fname,
                                  label,
                                });
                                setModelMenuOpen(false);
                              }}
                              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                                isActive
                                  ? 'bg-prism-indigo/15 text-prism-cyan font-medium'
                                  : 'text-ink hover:bg-elevated'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <Cpu size={12} />
                                <span className="truncate">{label}</span>
                              </span>
                            </button>
                          );
                        })}
                      </>
                    )}

                    <div className="mt-1.5 border-t border-subtle pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setModelMenuOpen(false);
                          setActiveMode('settings');
                        }}
                        className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] text-ink-muted hover:bg-elevated hover:text-ink"
                      >
                        <Settings size={11} />
                        <span>Manage models &amp; API keys...</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {isStreaming ? (
              <button
                type="button"
                data-testid="chat-stop-btn"
                onClick={stopStreaming}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500 text-white hover:opacity-90 transition-opacity"
                title="Stop generating"
              >
                <Square size={12} />
              </button>
            ) : (
              <div className="flex items-center gap-2">
                {aiBusyOutsideChat && (
                  <span
                    data-testid="chat-ai-busy-badge"
                    className="text-[10px] font-medium text-amber-400"
                  >
                    AI busy in Notes...
                  </span>
                )}
                <button
                  type="button"
                  data-testid="chat-send-btn"
                  disabled={!input.trim() || aiBusyOutsideChat}
                  onClick={() => void handleSubmit()}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-prism-indigo text-white hover:opacity-90 disabled:opacity-40 transition-opacity"
                  title={
                    aiBusyOutsideChat
                      ? 'AI is busy finishing another task'
                      : 'Send message'
                  }
                >
                  <ArrowUp size={15} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
