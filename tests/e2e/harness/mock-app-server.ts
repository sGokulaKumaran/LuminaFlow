import http from 'node:http';
import type { AddressInfo } from 'node:net';

const MOCK_APP_HTML = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LuminaFlow (Mock Testbed)</title>
  <link rel="icon" href="data:," />
  <style>
    :root {
      --bg-canvas: #141413;
      --bg-surface: #1B1B1A;
      --bg-elevated: #232321;
      --text-primary: #F8FAFC;
      --text-secondary: #94A3B8;
      --border-subtle: rgba(255, 255, 255, 0.1);
      --prism-indigo: #4F46E5;
      --prism-cyan: #22D3EE;
      --prism-starlight: #E0F2FE;
    }
    html[data-theme="light"] {
      --bg-canvas: #F8FAFC;
      --bg-surface: #FFFFFF;
      --bg-elevated: #F1F5F9;
      --text-primary: #0F172A;
      --text-secondary: #475569;
      --border-subtle: rgba(15, 23, 42, 0.1);
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: var(--bg-canvas);
      color: var(--text-primary);
      height: 100vh;
      display: flex;
      overflow: hidden;
    }
    .rail {
      width: 210px;
      background: var(--bg-surface);
      border-right: 1px solid var(--border-subtle);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 16px 12px;
    }
    .rail-group { display: flex; flex-direction: column; gap: 6px; }
    .nav-btn {
      background: transparent;
      color: var(--text-secondary);
      border: 1px solid transparent;
      border-radius: 8px;
      padding: 8px 12px;
      text-align: left;
      cursor: pointer;
      font-size: 13px;
      font-weight: 500;
    }
    .nav-btn.active {
      background: var(--bg-elevated);
      color: var(--text-primary);
      border-color: var(--prism-cyan);
    }
    .main {
      flex: 1;
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: 20px;
      overflow-y: auto;
      gap: 16px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--border-subtle);
      padding-bottom: 12px;
    }
    .card {
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 16px;
    }
    .row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn {
      background: var(--bg-elevated);
      color: var(--text-primary);
      border: 1px solid var(--border-subtle);
      border-radius: 6px;
      padding: 6px 12px;
      cursor: pointer;
      font-size: 13px;
    }
    .btn-primary {
      background: linear-gradient(135deg, var(--prism-indigo), var(--prism-cyan));
      color: #FFFFFF;
      border: none;
    }
    input, textarea {
      background: var(--bg-canvas);
      color: var(--text-primary);
      border: 1px solid var(--border-subtle);
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 13px;
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      width: 340px;
      height: 100vh;
      background: var(--bg-surface);
      border-left: 1px solid var(--border-subtle);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      z-index: 40;
    }
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
    }
    .modal {
      width: 480px;
      max-width: 92vw;
      background: var(--bg-surface);
      border: 1px solid var(--border-subtle);
      border-radius: 12px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .hidden { display: none !important; }
    .badge {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      background: var(--bg-elevated);
      border: 1px solid var(--border-subtle);
    }
    .chat-log {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 300px;
      overflow-y: auto;
    }
    .chat-msg {
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--bg-elevated);
      font-size: 13px;
    }
  </style>
</head>
<body>
  <aside class="rail">
    <div class="rail-group">
      <div class="row" style="padding: 4px 6px 12px;">
        <svg
          data-testid="lumina-logo"
          data-state="idle"
          width="28"
          height="28"
          viewBox="0 0 64 64"
          aria-label="LuminaFlow Logo"
        >
          <defs>
            <linearGradient id="lumina-prism" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#4F46E5" />
              <stop offset="60%" stop-color="#22D3EE" />
              <stop offset="100%" stop-color="#E0F2FE" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="56" height="56" rx="14" fill="#1B1B1A" stroke="url(#lumina-prism)" stroke-width="2" />
          <path d="M18 32 C22 18, 42 18, 46 32 C42 46, 22 46, 18 32 Z" fill="none" stroke="url(#lumina-prism)" stroke-width="2.5" />
          <path d="M32 20 L35 29 L44 32 L35 35 L32 44 L29 35 L20 32 L29 29 Z" fill="#E0F2FE" />
        </svg>
        <strong style="font-size: 14px;">LuminaFlow</strong>
      </div>
      <button type="button" class="nav-btn active" data-testid="nav-notes">Notes</button>
      <button type="button" class="nav-btn" data-testid="nav-todo">To-Do</button>
      <button type="button" class="nav-btn" data-testid="nav-chat">AI Chat</button>
    </div>
    <div class="rail-group">
      <button type="button" class="nav-btn" data-testid="nav-settings">Settings</button>
      <button type="button" class="nav-btn" data-testid="theme-toggle">Theme: Dark</button>
    </div>
  </aside>

  <main class="main" id="workspace-main"></main>

  <aside class="drawer hidden" data-testid="ai-slide-over" aria-label="AI Slide-Over">
    <div class="row" style="justify-content: space-between;">
      <strong>AI Sidekick (Ctrl+J)</strong>
      <button type="button" class="btn" data-testid="close-ai-slide-over">Close</button>
    </div>
    <div id="slide-over-output" class="chat-log"></div>
    <div class="row">
      <input type="text" id="slide-over-input" placeholder="Ask AI sidekick..." style="flex: 1;" />
      <button type="button" class="btn btn-primary" id="slide-over-send">Send</button>
    </div>
  </aside>

  <div class="modal-backdrop hidden" data-testid="command-palette">
    <div class="modal" role="dialog" aria-label="Command Palette">
      <div class="row" style="justify-content: space-between;">
        <strong>Command Palette (Ctrl+K)</strong>
        <button type="button" class="btn" data-testid="close-command-palette">Esc</button>
      </div>
      <input type="text" id="command-palette-input" data-testid="command-palette-input" placeholder="Search notes or run command..." />
      <div id="command-palette-results" class="chat-log"></div>
    </div>
  </div>

  <div class="modal-backdrop hidden" data-testid="quick-add-modal">
    <div class="modal" role="dialog" aria-label="Quick Add Task">
      <div class="row" style="justify-content: space-between;">
        <strong>Quick Add Task</strong>
        <button type="button" class="btn" data-testid="close-quick-add">Cancel</button>
      </div>
      <input type="text" id="quick-add-title" data-testid="quick-add-input" placeholder="Task title..." />
      <div class="row" style="justify-content: flex-end;">
        <button type="button" class="btn btn-primary" data-testid="quick-add-submit">Add Task</button>
      </div>
    </div>
  </div>

  <script>
    (function () {
      const state = {
        mode: 'notes',
        settings: null,
        chatSessionId: null,
        chatMessages: [],
        lastRoute: null,
        aiStatus: 'idle',
        tasks: [],
        notebooks: [],
        pages: [],
        keyStatuses: [],
        llamaStatus: null,
        errorBanner: null,
      };

      function getInternals() {
        return window.__TAURI_INTERNALS__;
      }

      async function invokeIpc(cmd, args) {
        const internals = getInternals();
        if (!internals || typeof internals.invoke !== 'function') {
          throw new Error('window.__TAURI_INTERNALS__ is unavailable');
        }
        return internals.invoke(cmd, args || {});
      }

      function createMockChannel(onmessage) {
        const internals = getInternals();
        let nextIndex = 0;
        const pending = {};
        let endIndex;
        let cbId = 0;
        cbId = internals.transformCallback(function (raw) {
          if (raw && typeof raw === 'object' && 'index' in raw) {
            const idx = raw.index;
            if ('end' in raw) {
              if (idx === nextIndex) internals.unregisterCallback(cbId);
              else endIndex = idx;
              return;
            }
            if (idx === nextIndex) {
              onmessage(raw.message);
              nextIndex += 1;
              while (nextIndex in pending) {
                onmessage(pending[nextIndex]);
                delete pending[nextIndex];
                nextIndex += 1;
              }
              if (nextIndex === endIndex) internals.unregisterCallback(cbId);
            } else {
              pending[idx] = raw.message;
            }
            return;
          }
          onmessage(raw);
        });
        return '__CHANNEL__:' + cbId;
      }

      function setLogoState(nextState) {
        state.aiStatus = nextState;
        const logo = document.querySelector('[data-testid="lumina-logo"]');
        if (logo) logo.setAttribute('data-state', nextState);
      }

      function applyTheme(theme) {
        const effective = theme === 'light' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', effective);
        const btn = document.querySelector('[data-testid="theme-toggle"]');
        if (btn) {
          btn.textContent = 'Theme: ' + (effective === 'dark' ? 'Dark' : 'Light');
        }
      }

      function updateNavActive() {
        ['notes', 'todo', 'chat', 'settings'].forEach(function (mode) {
          const el = document.querySelector('[data-testid="nav-' + mode + '"]');
          if (el) {
            el.classList.toggle('active', state.mode === mode);
          }
        });
      }

      function escapeHtml(str) {
        return String(str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      async function renderMain() {
        updateNavActive();
        const root = document.getElementById('workspace-main');
        if (!root) return;

        if (state.errorBanner) {
          root.innerHTML = '<div class="card" data-testid="ipc-error-banner">' + escapeHtml(state.errorBanner) + '</div>';
          return;
        }

        if (state.mode === 'notes') {
          const notebooksHtml = state.notebooks.map(function (nb) {
            return '<span class="badge">' + escapeHtml(nb.title) + '</span>';
          }).join(' ');
          root.innerHTML =
            '<div class="header"><h2>Notes Workspace</h2><span class="badge">Ctrl+K Search • Ctrl+J AI</span></div>' +
            '<div class="card" data-testid="workspace-notes">' +
              '<p>OneNote Hierarchy &amp; TipTap Testbed</p>' +
              '<div class="row">' +
                '<input type="text" id="new-notebook-title" placeholder="Notebook title..." />' +
                '<button type="button" class="btn btn-primary" id="create-notebook-btn">Create Notebook</button>' +
              '</div>' +
              '<div class="row" style="margin-top:12px;">' + (notebooksHtml || '<span class="badge">No notebooks yet</span>') + '</div>' +
            '</div>';
          const btn = document.getElementById('create-notebook-btn');
          if (btn) {
            btn.onclick = async function () {
              const input = document.getElementById('new-notebook-title');
              const title = input && input.value.trim() ? input.value.trim() : 'Untitled Notebook';
              await invokeIpc('create_notebook', { title: title });
              state.notebooks = await invokeIpc('list_notebooks');
              await renderMain();
            };
          }
          return;
        }

        if (state.mode === 'todo') {
          const tasksHtml = state.tasks.map(function (t) {
            return '<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border-subtle);">' +
              '<span>' + escapeHtml(t.title) + ' (' + escapeHtml(t.status) + ')</span>' +
              '<button type="button" class="btn complete-task-btn" data-task-id="' + escapeHtml(t.id) + '">' +
                (t.status === 'done' ? 'Reopen' : 'Complete') +
              '</button>' +
            '</div>';
          }).join('');
          root.innerHTML =
            '<div class="header"><h2>To-Do Workspace</h2><span class="badge">Tactical &amp; Strategic</span></div>' +
            '<div class="card" data-testid="workspace-todo">' +
              '<div class="row">' +
                '<input type="text" id="new-task-title" placeholder="New task title..." />' +
                '<button type="button" class="btn btn-primary" id="create-task-btn">Add Task</button>' +
              '</div>' +
              '<div style="margin-top:12px;">' + (tasksHtml || '<span class="badge">No tasks yet</span>') + '</div>' +
            '</div>';
          const addBtn = document.getElementById('create-task-btn');
          if (addBtn) {
            addBtn.onclick = async function () {
              const input = document.getElementById('new-task-title');
              const title = input && input.value.trim() ? input.value.trim() : 'New Task';
              await invokeIpc('create_task', { input: { title: title } });
              state.tasks = await invokeIpc('list_tasks', { smart_view: 'all', include_completed: true });
              await renderMain();
            };
          }
          root.querySelectorAll('.complete-task-btn').forEach(function (btn) {
            btn.onclick = async function () {
              const id = btn.getAttribute('data-task-id');
              const task = state.tasks.find(function (x) { return x.id === id; });
              await invokeIpc('complete_task', { id: id, completed: !(task && task.status === 'done') });
              state.tasks = await invokeIpc('list_tasks', { smart_view: 'all', include_completed: true });
              await renderMain();
            };
          });
          return;
        }

        if (state.mode === 'chat') {
          const s = state.settings || { enable_local_models: false, enable_only_local_models: false };
          const msgsHtml = state.chatMessages.map(function (m) {
            return '<div class="chat-msg" data-role="' + escapeHtml(m.role) + '">' +
              '<strong>' + escapeHtml(m.role) + ':</strong> ' + escapeHtml(m.content) +
            '</div>';
          }).join('');
          root.innerHTML =
            '<div class="header"><h2>AI Chat (Auto-Router)</h2>' +
              (state.lastRoute
                ? '<span class="badge" data-testid="chat-route-badge">' + escapeHtml(state.lastRoute.provider + ' • ' + state.lastRoute.intent) + '</span>'
                : '<span class="badge" data-testid="chat-route-badge">Auto-Routed</span>') +
            '</div>' +
            '<div class="card" data-testid="workspace-chat" style="display:flex;flex-direction:column;gap:12px;">' +
              '<div class="chat-log" data-testid="chat-messages">' + (msgsHtml || '<span class="badge">Start a conversation — zero manual model picker.</span>') + '</div>' +
              '<div class="row">' +
                '<input type="text" id="chat-prompt-input" data-testid="chat-input" placeholder="Ask LuminaFlow AI..." style="flex:1;" />' +
                '<button type="button" class="btn btn-primary" data-testid="chat-send">Send</button>' +
              '</div>' +
              '<div class="row" data-testid="chat-composer-subtray">' +
                '<label class="row"><input type="checkbox" data-testid="toggle-enable-local-models" ' + (s.enable_local_models ? 'checked' : '') + ' /> Enable Local Models</label>' +
                '<label class="row"><input type="checkbox" data-testid="toggle-enable-only-local-models" ' + (s.enable_only_local_models ? 'checked' : '') + ' /> Enable Only Local Models</label>' +
              '</div>' +
            '</div>';

          const tLocal = root.querySelector('[data-testid="toggle-enable-local-models"]');
          if (tLocal) {
            tLocal.onchange = async function () {
              state.settings = await invokeIpc('update_settings', {
                patch: { enable_local_models: tLocal.checked },
              });
            };
          }
          const tOnly = root.querySelector('[data-testid="toggle-enable-only-local-models"]');
          if (tOnly) {
            tOnly.onchange = async function () {
              state.settings = await invokeIpc('update_settings', {
                patch: { enable_only_local_models: tOnly.checked },
              });
            };
          }
          const sendBtn = root.querySelector('[data-testid="chat-send"]');
          if (sendBtn) {
            sendBtn.onclick = async function () {
              const input = root.querySelector('[data-testid="chat-input"]');
              const prompt = input ? input.value.trim() : '';
              if (!prompt) return;
              input.value = '';
              if (!state.chatSessionId) {
                const session = await invokeIpc('create_chat_session', { title: 'Testbed Chat' });
                state.chatSessionId = session.id;
              }
              state.chatMessages.push({ role: 'user', content: prompt });
              setLogoState('thinking');
              await renderMain();
              let streamingText = '';
              const assistantMsg = { role: 'assistant', content: '' };
              state.chatMessages.push(assistantMsg);
              const channel = createMockChannel(function (evt) {
                if (!evt || typeof evt !== 'object') return;
                if (evt.type === 'route_selected') {
                  state.lastRoute = evt;
                  setLogoState('streaming');
                } else if (evt.type === 'text_delta') {
                  streamingText += evt.delta;
                  assistantMsg.content = streamingText;
                } else if (evt.type === 'done') {
                  assistantMsg.content = evt.full_text || streamingText;
                }
              });
              try {
                await invokeIpc('send_chat_message', {
                  session_id: state.chatSessionId,
                  prompt: prompt,
                  channel: channel,
                });
              } catch (err) {
                assistantMsg.content = 'Error: ' + (err && err.message ? err.message : String(err));
              } finally {
                setLogoState('idle');
                await renderMain();
              }
            };
          }
          return;
        }

        if (state.mode === 'settings') {
          const s = state.settings || { enable_local_models: false, enable_only_local_models: false, quiet_hours_start: '22:00', quiet_hours_end: '08:00' };
          root.innerHTML =
            '<div class="header"><h2>Settings</h2><span class="badge">' + escapeHtml(s.quiet_hours_start + ' - ' + s.quiet_hours_end) + '</span></div>' +
            '<div class="card" data-testid="workspace-settings" style="display:flex;flex-direction:column;gap:12px;">' +
              '<label class="row"><input type="checkbox" data-testid="toggle-enable-local-models" ' + (s.enable_local_models ? 'checked' : '') + ' /> Enable Local Models</label>' +
              '<label class="row"><input type="checkbox" data-testid="toggle-enable-only-local-models" ' + (s.enable_only_local_models ? 'checked' : '') + ' /> Enable Only Local Models</label>' +
            '</div>';
          const tLocal = root.querySelector('[data-testid="toggle-enable-local-models"]');
          if (tLocal) {
            tLocal.onchange = async function () {
              state.settings = await invokeIpc('update_settings', {
                patch: { enable_local_models: tLocal.checked },
              });
            };
          }
          const tOnly = root.querySelector('[data-testid="toggle-enable-only-local-models"]');
          if (tOnly) {
            tOnly.onchange = async function () {
              state.settings = await invokeIpc('update_settings', {
                patch: { enable_only_local_models: tOnly.checked },
              });
            };
          }
        }
      }

      function toggleEl(selector, show) {
        const el = document.querySelector(selector);
        if (!el) return;
        const willShow = typeof show === 'boolean' ? show : el.classList.contains('hidden');
        el.classList.toggle('hidden', !willShow);
      }

      async function bootstrap() {
        try {
          state.settings = await invokeIpc('get_settings');
          applyTheme(state.settings.theme);
          state.notebooks = await invokeIpc('list_notebooks');
          state.tasks = await invokeIpc('list_tasks', { smart_view: 'all', include_completed: true });

          const internals = getInternals();
          const cbId = internals.transformCallback(function () {
            toggleEl('[data-testid="quick-add-modal"]', true);
            const input = document.getElementById('quick-add-title');
            if (input) input.focus();
          });
          await invokeIpc('plugin:event|listen', {
            event: 'tray://quick-add-task',
            target: { kind: 'Any' },
            handler: cbId,
          });
        } catch (err) {
          state.errorBanner = err && err.message ? err.message : String(err);
        }

        ['notes', 'todo', 'chat', 'settings'].forEach(function (mode) {
          const btn = document.querySelector('[data-testid="nav-' + mode + '"]');
          if (btn) {
            btn.onclick = async function () {
              state.mode = mode;
              await renderMain();
            };
          }
        });

        const themeBtn = document.querySelector('[data-testid="theme-toggle"]');
        if (themeBtn) {
          themeBtn.onclick = async function () {
            const nextTheme = state.settings && state.settings.theme === 'dark' ? 'light' : 'dark';
            state.settings = await invokeIpc('update_settings', { patch: { theme: nextTheme } });
            applyTheme(state.settings.theme);
          };
        }

        const closeAi = document.querySelector('[data-testid="close-ai-slide-over"]');
        if (closeAi) closeAi.onclick = function () { toggleEl('[data-testid="ai-slide-over"]', false); };

        const closePalette = document.querySelector('[data-testid="close-command-palette"]');
        if (closePalette) closePalette.onclick = function () { toggleEl('[data-testid="command-palette"]', false); };

        const closeQuickAdd = document.querySelector('[data-testid="close-quick-add"]');
        if (closeQuickAdd) closeQuickAdd.onclick = function () { toggleEl('[data-testid="quick-add-modal"]', false); };

        const quickAddSubmit = document.querySelector('[data-testid="quick-add-submit"]');
        if (quickAddSubmit) {
          quickAddSubmit.onclick = async function () {
            const titleEl = document.getElementById('quick-add-title');
            const title = titleEl ? titleEl.value.trim() : '';
            if (title) {
              await invokeIpc('create_task', { input: { title: title } });
              state.tasks = await invokeIpc('list_tasks', { smart_view: 'all', include_completed: true });
              titleEl.value = '';
            }
            toggleEl('[data-testid="quick-add-modal"]', false);
            if (state.mode === 'todo') await renderMain();
          };
        }

        window.addEventListener('keydown', function (e) {
          const mod = e.ctrlKey || e.metaKey;
          const k = (e.key || '').toLowerCase();
          if (mod && k === 'k') {
            e.preventDefault();
            toggleEl('[data-testid="command-palette"]');
            const inp = document.getElementById('command-palette-input');
            if (inp) inp.focus();
            return;
          }
          if (mod && k === 'j') {
            e.preventDefault();
            toggleEl('[data-testid="ai-slide-over"]');
            return;
          }
          if (e.key === 'Escape') {
            toggleEl('[data-testid="command-palette"]', false);
            toggleEl('[data-testid="ai-slide-over"]', false);
            toggleEl('[data-testid="quick-add-modal"]', false);
          }
        }, { capture: true });

        await renderMain();
      }

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrap);
      } else {
        void bootstrap();
      }
    })();
  </script>
</body>
</html>`;

export class MockAppServer {
  private server: http.Server | null = null;
  private boundUrl = '';
  private boundPort = 0;

  async start(): Promise<{ url: string; port: number }> {
    if (this.server) {
      return { url: this.boundUrl, port: this.boundPort };
    }

    this.server = http.createServer((req, res) => {
      const urlPath = (req.url ?? '/').split('?')[0];
      if (urlPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      if (urlPath === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, mode: 'mock-app' }));
        return;
      }
      if (urlPath === '/' || urlPath === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(MOCK_APP_HTML);
        return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });

    await new Promise<void>((resolve, reject) => {
      const srv = this.server!;
      srv.once('error', reject);
      srv.listen(0, '127.0.0.1', () => {
        srv.off('error', reject);
        const addr = srv.address() as AddressInfo;
        this.boundPort = addr.port;
        this.boundUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    return { url: this.boundUrl, port: this.boundPort };
  }

  async stop(): Promise<void> {
    if (!this.server) {
      return;
    }
    const srv = this.server;
    this.server = null;
    this.boundUrl = '';
    this.boundPort = 0;
    await new Promise<void>((resolve, reject) => {
      srv.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  getUrl(): string {
    return this.boundUrl;
  }

  get url(): string {
    return this.boundUrl;
  }

  get port(): number {
    return this.boundPort;
  }
}
