import rawManifest from '../../ai-manifest.json';

export interface AiManifestConfig {
  brandName: string;
  tagline: string;
  modelFilename: string;
  downloadUrl: string;
  sizeLabel: string;
  requirements: string;
  strengths: string[];
  runtime: {
    port: number;
    autoStart: boolean;
    contextSize: number;
    parallelSlots?: number;
    batchSize?: number;
    ubatchSize?: number;
    idleUnloadSeconds?: number;
    chatMaxTokens?: number;
    structureMaxTokens?: number;
    chatTemperature: number;
    structureTemperature: number;
    gpuLayers: number;
  };
}

export const AI_MANIFEST: AiManifestConfig = rawManifest;

export const TARGET_STORAGE_KEY = 'luminaflow_ai_target';
export const CLOUD_MODELS_STORAGE_KEY = 'luminaflow_cloud_models';

export function readSelectedAiTarget(): {
  provider: string;
  modelId?: string;
  label: string;
} {
  try {
    const raw = localStorage.getItem(TARGET_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        provider?: string;
        modelId?: string;
        label?: string;
      };
      if (parsed?.provider && parsed?.label) {
        return {
          provider: parsed.provider,
          modelId: parsed.modelId,
          label: parsed.label,
        };
      }
    }
  } catch {
    // ignore
  }
  return { provider: 'luminaflow', label: AI_MANIFEST.brandName };
}

export function readCloudModelsMap(): Record<string, string> {
  const defaults: Record<string, string> = {};
  for (const p of CLOUD_PROVIDER_CATALOG) {
    defaults[p.id] = p.defaultModel;
  }
  try {
    const raw = localStorage.getItem(CLOUD_MODELS_STORAGE_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...(JSON.parse(raw) as Record<string, string>) };
  } catch {
    return defaults;
  }
}

export interface ApiProviderPreset {
  id: string;
  label: string;
  kind: 'openai_compat' | 'gemini' | 'anthropic';
  baseUrl: string;
  defaultModel: string;
  keyOptional?: boolean;
  placeholder: string;
}

export const API_PROVIDER_PRESETS: readonly ApiProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    kind: 'openai_compat',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    placeholder: 'sk-...',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    kind: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    placeholder: 'AIza...',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    kind: 'anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-3-5-sonnet-latest',
    placeholder: 'sk-ant-...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    kind: 'openai_compat',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.5-flash',
    placeholder: 'sk-or-...',
  },
  {
    id: 'groq',
    label: 'Groq',
    kind: 'openai_compat',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    placeholder: 'gsk_...',
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    kind: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    placeholder: 'sk-...',
  },
  {
    id: 'nvidia_nim',
    label: 'NVIDIA NIM',
    kind: 'openai_compat',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    defaultModel: 'meta/llama-3.1-70b-instruct',
    placeholder: 'nvapi-...',
  },
  {
    id: 'grok',
    label: 'xAI Grok',
    kind: 'openai_compat',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    placeholder: 'xai-...',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    kind: 'openai_compat',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'llama3.2',
    keyOptional: true,
    placeholder: 'Optional (leave blank for local)',
  },
  {
    id: 'lmstudio',
    label: 'LM Studio (Local)',
    kind: 'openai_compat',
    baseUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    keyOptional: true,
    placeholder: 'Optional (leave blank for local)',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    kind: 'openai_compat',
    baseUrl: '',
    defaultModel: '',
    keyOptional: true,
    placeholder: 'API key (if required)',
  },
] as const;

export interface CloudProviderMeta {
  id: 'gemini' | 'openrouter' | 'nvidia_nim' | 'grok';
  label: string;
  defaultModel: string;
  endpoint: string;
  placeholder: string;
}

export const CLOUD_PROVIDER_CATALOG: readonly CloudProviderMeta[] = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    placeholder: 'AIza...',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    defaultModel: 'google/gemini-2.5-flash',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions',
    placeholder: 'sk-or-...',
  },
  {
    id: 'nvidia_nim',
    label: 'NVIDIA NIM',
    defaultModel: 'meta/llama-3.1-70b-instruct',
    endpoint: 'https://integrate.api.nvidia.com/v1/chat/completions',
    placeholder: 'nvapi-...',
  },
  {
    id: 'grok',
    label: 'xAI Grok',
    defaultModel: 'grok-3-mini',
    endpoint: 'https://api.x.ai/v1/chat/completions',
    placeholder: 'xai-...',
  },
] as const;

const STRUCTURAL_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'about', 'your',
  'have', 'not', 'but', 'are', 'was', 'were', 'has', 'had', 'can', 'will',
  'should', 'could', 'would', 'key', 'notes', 'note', 'action', 'actions',
  'items', 'item', 'tasks', 'task', 'summary', 'quick', 'fragments', 'fragment',
  'unclear', 'reminders', 'reminder', 'checks', 'check', 'verify', 'priority',
  'high', 'review', 'checklist', 'core', 'concepts', 'takeaways', 'decisions',
  'discussion', 'meeting', 'study', 'other', 'general', 'misc', 'details',
  'detail', 'topic', 'section', 'overview', 'follow', 'followup', 'open',
  'questions', 'question', 'points', 'main', 'ideas',
]);

function extractContentTokens(text: string): Set<string> {
  const tokens = new Set<string>();
  const parts = text.split(/[^a-zA-Z0-9:']+/);
  for (const raw of parts) {
    const w = raw.replace(/^[:']+|[:']+$/g, '').toLowerCase();
    if (!w) continue;
    if (/\d/.test(w) || (w.length >= 3 && !STRUCTURAL_STOPWORDS.has(w))) {
      tokens.add(w);
    }
  }
  return tokens;
}

export function verbatimStructureFallback(original: string): string {
  const fragments: string[] = [];
  for (const rawLine of original.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const matches = trimmed.match(/[^.?!;]+[.?!;]?/g);
    if (matches) {
      for (const m of matches) {
        const piece = m.trim();
        if (piece) fragments.push(piece);
      }
    }
  }

  if (fragments.length === 0) {
    return `## Quick Notes\n- ${original.trim()}`;
  }

  const checks: string[] = [];
  const notes: string[] = [];

  for (const frag of fragments) {
    const lower = frag.toLowerCase();
    const isCheck =
      frag.endsWith('?') ||
      lower.includes("don't forget") ||
      lower.includes('dont forget') ||
      lower.includes('don’t forget') ||
      lower.includes('remember') ||
      lower.includes('need to') ||
      lower.includes('todo') ||
      lower.includes('to-do') ||
      /^(buy|call|fix|check|finish)\s/.test(lower);
    if (isCheck) {
      checks.push(frag);
    } else {
      notes.push(frag);
    }
  }

  const sections: string[] = [];
  if (checks.length > 0) {
    sections.push(`## Reminders & Checks\n${checks.map((c) => `- [ ] ${c}`).join('\n')}`);
  }
  if (notes.length > 0) {
    sections.push(`## Quick Notes\n${notes.map((n) => `- ${n}`).join('\n')}`);
  }
  return sections.join('\n\n');
}

export function stripThinkTags(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
}

/**
 * Anti-hallucination guard for note structuring:
 * Ensures the structured output keeps the user's real words/numbers and does not
 * fabricate unrelated topics. Falls back to faithful verbatim grouping if drift occurs.
 */
export function guardStructuredOutput(original: string, candidate: string): string {
  const cleaned = stripThinkTags(candidate);
  if (!cleaned) {
    return verbatimStructureFallback(original);
  }
  const origTokens = extractContentTokens(original);
  if (origTokens.size === 0) return cleaned;

  const candTokens = extractContentTokens(cleaned);
  if (candTokens.size === 0) {
    return verbatimStructureFallback(original);
  }

  let preserved = 0;
  for (const t of origTokens) {
    if (candTokens.has(t)) preserved += 1;
  }
  const recall = preserved / origTokens.size;

  let novel = 0;
  for (const t of candTokens) {
    if (!origTokens.has(t)) novel += 1;
  }
  const novelRatio = novel / candTokens.size;

  const bulletLines = cleaned
    .split(/\r?\n/)
    .filter((l) => /^[-*]\s+/.test(l.trim())).length;
  const sentenceBreaks = (original.match(/[.?!;]/g) || []).length;

  if (
    recall < 0.60 ||
    (origTokens.size >= 3 && novelRatio > 0.55) ||
    (bulletLines <= 1 && sentenceBreaks >= 3)
  ) {
    return verbatimStructureFallback(original);
  }
  return cleaned;
}

export function isJsonStructuringAction(action: string): boolean {
  return (
    action === 'structure' ||
    action === 'structure_meeting' ||
    action === 'structure_study' ||
    action === 'structure_checklist' ||
    action === 'extract_todos'
  );
}

export function chunkNoteForBudget(text: string, maxChars = 2800): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  let current = '';
  for (const rawLine of trimmed.split(/\r?\n/)) {
    const line = rawLine.trimEnd();
    if (current.length + line.length + 1 > maxChars && current.trim()) {
      chunks.push(current.trim());
      current = '';
    }
    if (line.length > maxChars) {
      let rest = line;
      while (rest.length > maxChars) {
        let cut = maxChars;
        const ws = rest.slice(0, cut).lastIndexOf(' ');
        if (ws > maxChars / 3) cut = ws;
        const piece = rest.slice(0, cut).trim();
        if (piece) chunks.push(piece);
        rest = rest.slice(cut).trimStart();
      }
      if (rest) current += `${rest}\n`;
      continue;
    }
    current += `${line}\n`;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

export function structuredJsonToMarkdown(
  action: string,
  original: string,
  rawCandidate: string,
): string {
  const cleaned = stripThinkTags(rawCandidate);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end >= start) {
    try {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as {
        sections?: Array<{
          category?: string;
          items?: Array<{ task?: string; due?: string | null }>;
        }>;
      };
      const forceCheckbox =
        action === 'structure_checklist' ||
        action === 'extract_todos' ||
        action === 'structure_meeting';
      const sectionsMd: string[] = [];
      for (const sec of parsed.sections ?? []) {
        const heading = (sec.category || '').trim() || 'Notes';
        const lines: string[] = [];
        for (const item of sec.items ?? []) {
          const task = (item.task || '').trim();
          if (!task) continue;
          const due =
            item.due && item.due.trim() && item.due.trim().toLowerCase() !== 'null'
              ? item.due.trim()
              : null;
          const actionable =
            forceCheckbox ||
            Boolean(due) ||
            task.endsWith('?') ||
            /^(buy|call|fix|check|finish|submit|schedule|review|send)\s/i.test(task) ||
            /(todo|to-do|remember|need to)/i.test(task);
          const prefix = actionable ? '- [ ]' : '-';
          lines.push(due ? `${prefix} ${task} *(due: ${due})*` : `${prefix} ${task}`);
        }
        if (lines.length > 0) {
          sectionsMd.push(`## ${heading}\n${lines.join('\n')}`);
        }
      }
      if (sectionsMd.length > 0) {
        return guardStructuredOutput(original, sectionsMd.join('\n\n'));
      }
    } catch {
      // fall through to guardStructuredOutput
    }
  }
  return guardStructuredOutput(original, cleaned);
}

export function trimMessagesToBudget(
  systemPrompt: string,
  messages: Array<{ role: string; content: string }>,
  ctxTokens = 2048,
  reserveOutputTokens = 512,
): Array<{ role: string; content: string }> {
  if (messages.length === 0) return [];
  const safeInputTokens = Math.max(256, ctxTokens - reserveOutputTokens - 64);
  let remaining = Math.max(240, safeInputTokens * 3 - (systemPrompt.length + 32));
  const last = messages[messages.length - 1];
  const truncate = (s: string, cap: number) => {
    if (s.length <= cap) return s;
    const marker = '\n...[trimmed to fit local memory]';
    const keep = Math.max(0, cap - marker.length);
    return `${s.slice(0, keep).trimEnd()}${marker}`;
  };
  const newest = {
    role: last.role,
    content: truncate(last.content, Math.max(240, remaining)),
  };
  remaining = Math.max(0, remaining - (newest.content.length + 24));
  const keptRev = [newest];
  for (let i = messages.length - 2; i >= 0; i--) {
    const m = messages[i];
    const cost = m.content.length + 24;
    if (cost > remaining) break;
    remaining -= cost;
    keptRev.push(m);
  }
  return keptRev.reverse();
}

export function synthesizeMissingWorkspaceAction(
  userPrompt: string,
  assistantReply: string,
): string | null {
  if (
    assistantReply.includes('[[ACTION:CREATE_TODO|') ||
    assistantReply.includes('[[ACTION:CREATE_NOTE|')
  ) {
    return null;
  }
  const trimmed = userPrompt.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.endsWith('?') &&
    !lower.startsWith('can you create') &&
    !lower.startsWith('could you create')
  ) {
    return null;
  }
  const wantsTodo =
    ((lower.includes('create ') || lower.includes('add ') || lower.includes('make ')) &&
      (lower.includes('to-do') || lower.includes('todo') || lower.includes('task'))) ||
    /^todo:|^remind me to\s/i.test(lower);
  if (wantsTodo) {
    const title = trimmed
      .replace(
        /^(please\s+|can you\s+|could you\s+|(create|add|make)\s+(a|an)?\s*((high|low|p[1-4]|urgent|quick|new)\s+)*(priority\s+)?(to-?do|task)\s*(to|for)?\s+|remind me to\s+|todo:\s*)+/i,
        '',
      )
      .replace(/^["'<]+|["'>.]+$/g, '')
      .replace(/\|/g, '-')
      .slice(0, 72)
      .trim() || 'New To-Do';
    const prio =
      /(p1|urgent|high priority|critical)/i.test(lower)
        ? 'p1'
        : /(p3|low priority)/i.test(lower)
          ? 'p3'
          : lower.includes('p4')
            ? 'p4'
            : 'p2';
    return `[[ACTION:CREATE_TODO|title=${title}|priority=${prio}|notes=Created via LuminaFlow AI]]`;
  }
  const wantsNote = /(create|save|make)\s+a\s+note|new\s+note\s+titled/i.test(lower);
  if (wantsNote) {
    const stripped = trimmed.replace(
      /^(please\s+|can you\s+|could you\s+|(save|create|make)\s+a\s+note\s*(titled|called)?\s*|new\s+note\s+titled\s*)+/i,
      '',
    );
    const withIdx = stripped.toLowerCase().indexOf(' with ');
    const colonIdx = stripped.indexOf(':');
    let rawTitle = stripped;
    let rawBody = stripped;
    if (withIdx > 0) {
      rawTitle = stripped.slice(0, withIdx);
      rawBody = stripped.slice(withIdx + 6).trim();
    } else if (colonIdx > 0) {
      rawTitle = stripped.slice(0, colonIdx);
      rawBody = stripped.slice(colonIdx + 1).trim();
    }
    const title =
      rawTitle.replace(/^["'<]+|["'>.]+$/g, '').replace(/\|/g, '-').slice(0, 72).trim() ||
      'AI Note';
    const body = (rawBody || title).replace(/\|/g, '-').replace(/\r?\n/g, ' ');
    return `[[ACTION:CREATE_NOTE|title=${title}|content=${body}]]`;
  }
  return null;
}

function isStructuringIntentText(lower: string): boolean {
  if (/^(how|what|why|when)\s/.test(lower) && lower.endsWith('?')) {
    return false;
  }
  return (
    lower.includes('structure it') ||
    lower.includes('structure this') ||
    lower.includes('structure my') ||
    lower.includes('structure these') ||
    lower.includes('structure and clean up') ||
    lower.includes('organize it') ||
    lower.includes('organize this') ||
    lower.includes('organize my') ||
    lower.includes('organize these') ||
    lower.includes('clean up this note') ||
    lower.includes('clean up these notes') ||
    lower.includes('clean up my active note') ||
    lower.includes('turn this into headings') ||
    lower.includes('into headings & checklists') ||
    lower.startsWith('structure:') ||
    lower.startsWith('organize:')
  );
}

export function extractChatStructuringNote(userContent: string): string | null {
  const trimmed = userContent.trim();
  if (!trimmed) return null;

  const ctxMarker = '\n---\nContext:\n';
  const ctxIdx = trimmed.indexOf(ctxMarker);
  if (ctxIdx >= 0) {
    const promptPart = trimmed.slice(0, ctxIdx).toLowerCase();
    if (!isStructuringIntentText(promptPart)) return null;
    const contextPart = trimmed.slice(ctxIdx + ctxMarker.length);
    const bodyIdx = contextPart.indexOf(':\n');
    const noteBody =
      bodyIdx >= 0 ? contextPart.slice(bodyIdx + 2).trim() : contextPart.trim();
    return noteBody.length >= 10 ? noteBody : null;
  }

  if (!isStructuringIntentText(trimmed.toLowerCase())) {
    return null;
  }

  const lines = trimmed.split(/\r?\n/);
  if (lines.length >= 2) {
    const kept = lines.filter((line) => {
      const lower = line.trim().toLowerCase();
      if (!lower) return true;
      return !(isStructuringIntentText(lower) && lower.length <= 110);
    });
    const body = kept.join('\n').trim();
    return body.length >= 20 ? body : null;
  }

  const stripped = trimmed
    .replace(
      /^(please\s+|can you\s+|could you\s+|(structure|organize)\s+(these notes|this note|my notes|this)?\s*:\s*)+/i,
      '',
    )
    .trim();
  if (stripped.length >= 25 && stripped.length < trimmed.length) {
    return stripped;
  }
  return null;
}
