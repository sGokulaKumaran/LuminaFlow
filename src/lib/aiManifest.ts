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
