import type {
  CreateNotebookInput,
  CreatePageInput,
  CreateSectionInput,
  DeletedNotesDto,
  ExportNotesInput,
  ExportResultDto,
  NotebookDto,
  NoteSearchResultDto,
  PageDetailDto,
  PageOrderUpdate,
  PageSummaryDto,
  SearchNotesInput,
  SectionDto,
  TagDto,
  UpdateNotebookInput,
  UpdatePageInput,
  UpdateSectionInput,
} from './types';

const NOTES_STORAGE_KEY = 'luminaflow-notes-fallback';
const DEFAULT_CONTENT_JSON = '{"type":"doc","content":[{"type":"paragraph"}]}';

interface FallbackTagRecord {
  id: string;
  name: string;
  color: string;
  created_at: string;
}

interface FallbackPageRecord {
  id: string;
  section_id: string;
  parent_page_id: string | null;
  title: string;
  content_json: string;
  plain_text: string;
  sort_order: number;
  is_pinned: boolean;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface FallbackNotebookRecord extends NotebookDto {
  deleted_at?: string | null;
}

interface FallbackSectionRecord extends SectionDto {
  deleted_at?: string | null;
}

interface FallbackNotesStore {
  notebooks: FallbackNotebookRecord[];
  sections: FallbackSectionRecord[];
  pages: FallbackPageRecord[];
  tags: FallbackTagRecord[];
  page_tags: Array<{ page_id: string; tag_id: string }>;
}

function emptyStore(): FallbackNotesStore {
  return {
    notebooks: [],
    sections: [],
    pages: [],
    tags: [],
    page_tags: [],
  };
}

let memoryStore: FallbackNotesStore = emptyStore();
let idCounter = 0;

function nextId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  idCounter += 1;
  return `${prefix}-${Date.now()}-${idCounter}`;
}

function nowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function readStore(): FallbackNotesStore {
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<FallbackNotesStore>;
        memoryStore = {
          notebooks: parsed.notebooks ?? [],
          sections: parsed.sections ?? [],
          pages: parsed.pages ?? [],
          tags: parsed.tags ?? [],
          page_tags: parsed.page_tags ?? [],
        };
        return memoryStore;
      }
    } catch {
      // Ignore malformed localStorage
    }
  }
  return memoryStore;
}

function writeStore(next: FallbackNotesStore): void {
  memoryStore = next;
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function resetFallbackNotes(): void {
  memoryStore = emptyStore();
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.removeItem(NOTES_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

interface TipTapNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: Array<{ type?: string; attrs?: Record<string, unknown> }>;
  content?: TipTapNode[];
}

export function extractPlainTextFromTipTap(raw: string): string {
  try {
    const root = JSON.parse(raw) as TipTapNode;
    const parts: string[] = [];
    const walk = (node: TipTapNode) => {
      if (typeof node.text === 'string') {
        parts.push(node.text);
      }
      if (node.type === 'hardBreak') {
        parts.push('\n');
      }
      if (Array.isArray(node.content)) {
        node.content.forEach((child, idx) => {
          walk(child);
          const blockTypes = new Set([
            'paragraph',
            'heading',
            'blockquote',
            'codeBlock',
            'callout',
            'listItem',
            'taskItem',
            'tableRow',
          ]);
          if (child.type && blockTypes.has(child.type) && idx + 1 < node.content!.length) {
            parts.push('\n');
          }
        });
      }
    };
    walk(root);
    return parts.join('').trim();
  } catch {
    return raw.trim();
  }
}

function getTagsForPage(store: FallbackNotesStore, pageId: string): string[] {
  const tagMap = new Map(store.tags.map((t) => [t.id, t.name]));
  return store.page_tags
    .filter((pt) => pt.page_id === pageId)
    .map((pt) => tagMap.get(pt.tag_id))
    .filter((name): name is string => Boolean(name))
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

function toPageSummary(store: FallbackNotesStore, page: FallbackPageRecord): PageSummaryDto {
  return {
    id: page.id,
    section_id: page.section_id,
    parent_page_id: page.parent_page_id,
    title: page.title,
    sort_order: page.sort_order,
    is_pinned: page.is_pinned,
    tags: getTagsForPage(store, page.id),
    created_at: page.created_at,
    updated_at: page.updated_at,
  };
}

function toPageDetail(store: FallbackNotesStore, page: FallbackPageRecord): PageDetailDto {
  return {
    ...toPageSummary(store, page),
    content_json: page.content_json,
    plain_text: page.plain_text,
  };
}

export function fallbackListNotebooks(): NotebookDto[] {
  const store = readStore();
  return store.notebooks
    .filter((n) => !n.deleted_at)
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

export function fallbackCreateNotebook(input: CreateNotebookInput): NotebookDto {
  const title = input.title.trim();
  if (!title) throw new Error('Notebook title cannot be empty');
  const store = readStore();
  const maxOrder = store.notebooks.reduce((m, n) => Math.max(m, n.sort_order), -1);
  const now = nowIso();
  const nb: NotebookDto = {
    id: nextId('nb'),
    title,
    color: input.color?.trim() || '#4F46E5',
    icon: input.icon?.trim() || 'book',
    sort_order: maxOrder + 1,
    created_at: now,
    updated_at: now,
  };
  writeStore({ ...store, notebooks: [...store.notebooks, nb] });
  return nb;
}

export function fallbackUpdateNotebook(input: UpdateNotebookInput): NotebookDto {
  const store = readStore();
  const idx = store.notebooks.findIndex((n) => n.id === input.id);
  if (idx === -1) throw new Error(`Notebook '${input.id}' not found`);
  const existing = store.notebooks[idx];
  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  if (!nextTitle) throw new Error('Notebook title cannot be empty');
  const updated: NotebookDto = {
    ...existing,
    title: nextTitle,
    color: input.color !== undefined ? input.color.trim() || existing.color : existing.color,
    icon: input.icon !== undefined ? input.icon.trim() || existing.icon : existing.icon,
    sort_order: input.sort_order ?? existing.sort_order,
    updated_at: nowIso(),
  };
  const nextNotebooks = [...store.notebooks];
  nextNotebooks[idx] = updated;
  writeStore({ ...store, notebooks: nextNotebooks });
  return updated;
}

export function fallbackDeleteNotebook(id: string): void {
  const store = readStore();
  if (!store.notebooks.some((n) => n.id === id && !n.deleted_at)) {
    throw new Error(`Notebook '${id}' not found`);
  }
  const now = nowIso();
  const sectionIds = new Set(
    store.sections.filter((s) => s.notebook_id === id).map((s) => s.id),
  );
  writeStore({
    ...store,
    notebooks: store.notebooks.map((n) => (n.id === id ? { ...n, deleted_at: now } : n)),
    sections: store.sections.map((s) =>
      s.notebook_id === id && !s.deleted_at ? { ...s, deleted_at: now } : s,
    ),
    pages: store.pages.map((p) =>
      sectionIds.has(p.section_id) && !p.deleted_at ? { ...p, deleted_at: now } : p,
    ),
  });
}

export function fallbackListSections(notebookId: string): SectionDto[] {
  const store = readStore();
  if (!store.notebooks.some((n) => n.id === notebookId && !n.deleted_at)) {
    throw new Error(`Notebook '${notebookId}' not found`);
  }
  return store.sections
    .filter((s) => s.notebook_id === notebookId && !s.deleted_at)
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));
}

export function fallbackCreateSection(input: CreateSectionInput): SectionDto {
  const store = readStore();
  if (!store.notebooks.some((n) => n.id === input.notebook_id)) {
    throw new Error(`Notebook '${input.notebook_id}' not found`);
  }
  const title = input.title.trim();
  if (!title) throw new Error('Section title cannot be empty');
  const maxOrder = store.sections
    .filter((s) => s.notebook_id === input.notebook_id)
    .reduce((m, s) => Math.max(m, s.sort_order), -1);
  const now = nowIso();
  const sec: SectionDto = {
    id: nextId('sec'),
    notebook_id: input.notebook_id,
    title,
    color: input.color?.trim() || '#22D3EE',
    sort_order: maxOrder + 1,
    created_at: now,
    updated_at: now,
  };
  writeStore({ ...store, sections: [...store.sections, sec] });
  return sec;
}

export function fallbackUpdateSection(input: UpdateSectionInput): SectionDto {
  const store = readStore();
  const idx = store.sections.findIndex((s) => s.id === input.id);
  if (idx === -1) throw new Error(`Section '${input.id}' not found`);
  const existing = store.sections[idx];
  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  if (!nextTitle) throw new Error('Section title cannot be empty');
  const updated: SectionDto = {
    ...existing,
    title: nextTitle,
    color: input.color !== undefined ? input.color.trim() || existing.color : existing.color,
    sort_order: input.sort_order ?? existing.sort_order,
    updated_at: nowIso(),
  };
  const nextSections = [...store.sections];
  nextSections[idx] = updated;
  writeStore({ ...store, sections: nextSections });
  return updated;
}

export function fallbackDeleteSection(id: string): void {
  const store = readStore();
  if (!store.sections.some((s) => s.id === id && !s.deleted_at)) {
    throw new Error(`Section '${id}' not found`);
  }
  const now = nowIso();
  writeStore({
    ...store,
    sections: store.sections.map((s) => (s.id === id ? { ...s, deleted_at: now } : s)),
    pages: store.pages.map((p) =>
      p.section_id === id && !p.deleted_at ? { ...p, deleted_at: now } : p,
    ),
  });
}

export function fallbackListPages(sectionId: string): PageSummaryDto[] {
  const store = readStore();
  const sec = store.sections.find((s) => s.id === sectionId && !s.deleted_at);
  if (!sec || !store.notebooks.some((n) => n.id === sec.notebook_id && !n.deleted_at)) {
    throw new Error(`Section '${sectionId}' not found`);
  }
  return store.pages
    .filter((p) => p.section_id === sectionId && !p.deleted_at)
    .sort(
      (a, b) =>
        Number(b.is_pinned) - Number(a.is_pinned) ||
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at),
    )
    .map((p) => toPageSummary(store, p));
}

export function fallbackGetPage(id: string): PageDetailDto {
  const store = readStore();
  const page = store.pages.find((p) => p.id === id && !p.deleted_at);
  if (!page) throw new Error(`Page '${id}' not found`);
  return toPageDetail(store, page);
}

export function fallbackCreatePage(input: CreatePageInput): PageDetailDto {
  const store = readStore();
  if (!store.sections.some((s) => s.id === input.section_id)) {
    throw new Error(`Section '${input.section_id}' not found`);
  }
  const parentId = input.parent_page_id?.trim() || null;
  if (parentId) {
    const parent = store.pages.find((p) => p.id === parentId);
    if (!parent) throw new Error(`Parent page '${parentId}' not found`);
    if (parent.section_id !== input.section_id) {
      throw new Error('Parent page must belong to the same section');
    }
  }
  const title = input.title?.trim() || 'Untitled Page';
  const contentJson = input.content_json?.trim() || DEFAULT_CONTENT_JSON;
  JSON.parse(contentJson);
  const plainText =
    input.plain_text !== undefined ? input.plain_text : extractPlainTextFromTipTap(contentJson);
  const maxOrder = store.pages
    .filter((p) => p.section_id === input.section_id && p.parent_page_id === parentId)
    .reduce((m, p) => Math.max(m, p.sort_order), -1);
  const now = nowIso();
  const page: FallbackPageRecord = {
    id: nextId('page'),
    section_id: input.section_id,
    parent_page_id: parentId,
    title,
    content_json: contentJson,
    plain_text: plainText,
    sort_order: maxOrder + 1,
    is_pinned: false,
    created_at: now,
    updated_at: now,
  };
  const nextStore = { ...store, pages: [...store.pages, page] };
  writeStore(nextStore);
  return toPageDetail(nextStore, page);
}

export function fallbackUpdatePage(input: UpdatePageInput): PageDetailDto {
  const store = readStore();
  const idx = store.pages.findIndex((p) => p.id === input.id);
  if (idx === -1) throw new Error(`Page '${input.id}' not found`);
  const existing = store.pages[idx];

  const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
  if (!nextTitle) throw new Error('Page title cannot be empty');

  const nextContent =
    input.content_json !== undefined ? input.content_json : existing.content_json;
  if (input.content_json !== undefined) {
    JSON.parse(nextContent);
  }
  const nextPlain =
    input.plain_text !== undefined
      ? input.plain_text
      : input.content_json !== undefined
        ? extractPlainTextFromTipTap(nextContent)
        : existing.plain_text;

  let nextParent = existing.parent_page_id;
  if (input.clear_parent || input.parent_page_id === '' || input.parent_page_id === null) {
    if (input.clear_parent || input.parent_page_id !== undefined) {
      nextParent = null;
    }
  } else if (input.parent_page_id !== undefined) {
    const newPid = input.parent_page_id.trim();
    if (newPid === existing.id) {
      throw new Error('Page cannot be its own parent');
    }
    const parent = store.pages.find((p) => p.id === newPid);
    if (!parent) throw new Error(`Parent page '${newPid}' not found`);
    if (parent.section_id !== existing.section_id) {
      throw new Error('Cannot move page under a parent in a different section');
    }
    let cursor: string | null = parent.parent_page_id;
    while (cursor) {
      if (cursor === existing.id) {
        throw new Error('Cannot move page under its own descendant (cycle detected)');
      }
      cursor = store.pages.find((p) => p.id === cursor)?.parent_page_id ?? null;
    }
    nextParent = newPid;
  }

  const updated: FallbackPageRecord = {
    ...existing,
    title: nextTitle,
    content_json: nextContent,
    plain_text: nextPlain,
    parent_page_id: nextParent,
    is_pinned: input.is_pinned ?? existing.is_pinned,
    sort_order: input.sort_order ?? existing.sort_order,
    updated_at: nowIso(),
  };
  const nextPages = [...store.pages];
  nextPages[idx] = updated;
  const nextStore = { ...store, pages: nextPages };
  writeStore(nextStore);
  return toPageDetail(nextStore, updated);
}

export function fallbackDeletePage(id: string): void {
  const store = readStore();
  if (!store.pages.some((p) => p.id === id && !p.deleted_at)) {
    throw new Error(`Page '${id}' not found`);
  }
  const toDelete = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of store.pages) {
      if (!p.deleted_at && p.parent_page_id && toDelete.has(p.parent_page_id) && !toDelete.has(p.id)) {
        toDelete.add(p.id);
        changed = true;
      }
    }
  }
  const now = nowIso();
  writeStore({
    ...store,
    pages: store.pages.map((p) => (toDelete.has(p.id) ? { ...p, deleted_at: now } : p)),
  });
}

export function fallbackSetPageTags(pageId: string, tags: string[]): string[] {
  const store = readStore();
  if (!store.pages.some((p) => p.id === pageId)) {
    throw new Error(`Page '${pageId}' not found`);
  }

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of tags) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      normalized.push(trimmed);
    }
  }

  const nextTags = [...store.tags];
  const nextPageTags = store.page_tags.filter((pt) => pt.page_id !== pageId);
  const now = nowIso();

  for (const name of normalized) {
    let existing = nextTags.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (!existing) {
      existing = {
        id: nextId('tag'),
        name,
        color: '#4F46E5',
        created_at: now,
      };
      nextTags.push(existing);
    }
    nextPageTags.push({ page_id: pageId, tag_id: existing.id });
  }

  const nextStore: FallbackNotesStore = {
    ...store,
    tags: nextTags,
    page_tags: nextPageTags,
  };
  writeStore(nextStore);
  return getTagsForPage(nextStore, pageId);
}

export function fallbackListAllTags(): TagDto[] {
  const store = readStore();
  const activeSections = new Set(
    store.sections
      .filter((s) => !s.deleted_at && store.notebooks.some((n) => n.id === s.notebook_id && !n.deleted_at))
      .map((s) => s.id),
  );
  const activePages = new Set(
    store.pages.filter((p) => !p.deleted_at && activeSections.has(p.section_id)).map((p) => p.id),
  );
  const counts = new Map<string, number>();
  for (const pt of store.page_tags) {
    if (activePages.has(pt.page_id)) {
      counts.set(pt.tag_id, (counts.get(pt.tag_id) ?? 0) + 1);
    }
  }
  return store.tags
    .map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      page_count: counts.get(t.id) ?? 0,
      created_at: t.created_at,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

function buildSnippet(text: string, tokens: string[], title: string): string {
  const source = text.trim() || title.trim();
  if (!source) return '';
  if (tokens.length === 0) {
    return source.length > 160 ? `${source.slice(0, 160)}...` : source;
  }
  const lower = source.toLowerCase();
  let matchIdx = -1;
  let matchLen = 0;
  for (const tok of tokens) {
    const idx = lower.indexOf(tok.toLowerCase());
    if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) {
      matchIdx = idx;
      matchLen = tok.length;
    }
  }
  if (matchIdx === -1) {
    return source.length > 160 ? `${source.slice(0, 160)}...` : source;
  }
  const start = Math.max(0, matchIdx - 40);
  const end = Math.min(source.length, matchIdx + matchLen + 80);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < source.length ? '...' : '';
  const before = source.slice(start, matchIdx);
  const matched = source.slice(matchIdx, matchIdx + matchLen);
  const after = source.slice(matchIdx + matchLen, end);
  return `${prefix}${before}[${matched}]${after}${suffix}`;
}

export function fallbackSearchNotes(input: SearchNotesInput): NoteSearchResultDto[] {
  const store = readStore();
  const nbFilter = input.notebook_id?.trim() || null;
  const tagFilter = input.tag?.trim().toLowerCase() || null;
  const limit = Math.min(100, Math.max(1, input.limit ?? 20));

  const tokens = input.query
    .split(/\s+/)
    .map((t) => t.replace(/\*+$/, '').trim())
    .filter((t) => /[a-zA-Z0-9]/.test(t));

  if (tokens.length === 0 && !nbFilter && !tagFilter) {
    return [];
  }

  const sectionById = new Map(store.sections.filter((s) => !s.deleted_at).map((s) => [s.id, s]));
  const notebookById = new Map(store.notebooks.filter((n) => !n.deleted_at).map((n) => [n.id, n]));

  const results: NoteSearchResultDto[] = [];

  for (const page of store.pages) {
    if (page.deleted_at) continue;
    const section = sectionById.get(page.section_id);
    if (!section) continue;
    const notebook = notebookById.get(section.notebook_id);
    if (!notebook) continue;
    if (nbFilter && notebook.id !== nbFilter) continue;

    const tags = getTagsForPage(store, page.id);
    if (tagFilter && !tags.some((t) => t.toLowerCase() === tagFilter)) continue;

    if (tokens.length === 0) {
      results.push({
        page_id: page.id,
        section_id: section.id,
        notebook_id: notebook.id,
        notebook_title: notebook.title,
        section_title: section.title,
        title: page.title,
        snippet: buildSnippet(page.plain_text, [], page.title),
        rank: 0,
        tags,
        updated_at: page.updated_at,
      });
      continue;
    }

    const titleLower = page.title.toLowerCase();
    const textLower = page.plain_text.toLowerCase();
    const tagsLower = tags.join(' ').toLowerCase();

    let score = 0;
    let allMatched = true;
    for (const tok of tokens) {
      const needle = tok.toLowerCase();
      const inTitle = titleLower.includes(needle);
      const inTags = tagsLower.includes(needle);
      const inText = textLower.includes(needle);
      if (!inTitle && !inTags && !inText) {
        allMatched = false;
        break;
      }
      if (inTitle) score -= 5;
      if (inTags) score -= 3;
      if (inText) score -= 1;
    }

    if (allMatched) {
      results.push({
        page_id: page.id,
        section_id: section.id,
        notebook_id: notebook.id,
        notebook_title: notebook.title,
        section_title: section.title,
        title: page.title,
        snippet: buildSnippet(page.plain_text, tokens, page.title),
        rank: score,
        tags,
        updated_at: page.updated_at,
      });
    }
  }

  return results
    .sort((a, b) => a.rank - b.rank || b.updated_at.localeCompare(a.updated_at))
    .slice(0, limit);
}

// TipTap JSON -> GFM Markdown (mirrors src-tauri/src/notes/export.rs)
function longestBacktickRun(text: string): number {
  let max = 0;
  let cur = 0;
  for (const ch of text) {
    if (ch === '`') {
      cur += 1;
      if (cur > max) max = cur;
    } else {
      cur = 0;
    }
  }
  return max;
}

function collectRawText(node: TipTapNode): string {
  let out = node.text ?? '';
  if (node.type === 'hardBreak') out += '\n';
  if (Array.isArray(node.content)) {
    for (const child of node.content) out += collectRawText(child);
  }
  return out;
}

function renderTextWithMarks(node: TipTapNode): string {
  const raw = node.text ?? '';
  const marks = node.marks ?? [];
  if (marks.length === 0) return raw;

  let hasCode = false;
  let hasBold = false;
  let hasItalic = false;
  let hasStrike = false;
  let link: { href: string; title?: string } | null = null;

  for (const m of marks) {
    if (m.type === 'code') hasCode = true;
    else if (m.type === 'bold') hasBold = true;
    else if (m.type === 'italic') hasItalic = true;
    else if (m.type === 'strike') hasStrike = true;
    else if (m.type === 'link') {
      const href = String(m.attrs?.href ?? '');
      const title = m.attrs?.title ? String(m.attrs.title) : undefined;
      if (href) link = { href, title };
    }
  }

  let out = raw;
  if (hasCode) {
    const fence = '`'.repeat(longestBacktickRun(raw) + 1);
    out = raw.startsWith('`') || raw.endsWith('`') ? `${fence} ${raw} ${fence}` : `${fence}${raw}${fence}`;
  }
  if (hasStrike) out = `~~${out}~~`;
  if (hasItalic) out = `*${out}*`;
  if (hasBold) out = `**${out}**`;
  if (link) {
    out = link.title
      ? `[${out}](${link.href} "${link.title.replace(/"/g, '\\"')}")`
      : `[${out}](${link.href})`;
  }
  return out;
}

function renderImageNode(node: TipTapNode): string {
  const src = String(node.attrs?.src ?? '');
  const alt = String(node.attrs?.alt ?? '');
  const title = node.attrs?.title ? String(node.attrs.title) : '';
  return title ? `![${alt}](${src} "${title.replace(/"/g, '\\"')}")` : `![${alt}](${src})`;
}

function renderInlines(nodes: TipTapNode[], inTableCell = false): string {
  return nodes
    .map((node) => {
      if (node.type === 'text') return renderTextWithMarks(node);
      if (node.type === 'hardBreak') return inTableCell ? '<br>' : '  \n';
      if (node.type === 'image') return renderImageNode(node);
      if (Array.isArray(node.content)) return renderInlines(node.content, inTableCell);
      return node.text ?? '';
    })
    .join('');
}

function renderListItem(item: TipTapNode, prefix: string, indent: string): string {
  const children = item.content ?? [];
  if (children.length === 0) return prefix.trimEnd();
  const lines: string[] = [];
  children.forEach((child, idx) => {
    const rendered = renderBlock(child);
    if (idx === 0) {
      const split = rendered.split('\n');
      lines.push(`${prefix}${split[0] ?? ''}`);
      for (let i = 1; i < split.length; i++) {
        lines.push(split[i] ? `${indent}${split[i]}` : '');
      }
    } else if (rendered) {
      lines.push(
        rendered
          .split('\n')
          .map((l) => (l ? `${indent}${l}` : ''))
          .join('\n'),
      );
    }
  });
  return lines.join('\n');
}

function renderBlock(node: TipTapNode): string {
  switch (node.type) {
    case 'doc':
      return (node.content ?? []).map(renderBlock).filter(Boolean).join('\n\n');
    case 'paragraph':
      return renderInlines(node.content ?? []);
    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${'#'.repeat(level)} ${renderInlines(node.content ?? [])}`;
    }
    case 'horizontalRule':
      return '---';
    case 'bulletList':
      return (node.content ?? []).map((item) => renderListItem(item, '- ', '  ')).join('\n');
    case 'orderedList': {
      const start = Math.max(1, Number(node.attrs?.start ?? 1));
      return (node.content ?? [])
        .map((item, idx) => {
          const prefix = `${start + idx}. `;
          return renderListItem(item, prefix, ' '.repeat(prefix.length));
        })
        .join('\n');
    }
    case 'taskList':
      return (node.content ?? [])
        .map((item) => {
          const checked = Boolean(item.attrs?.checked);
          return renderListItem(item, checked ? '- [x] ' : '- [ ] ', '  ');
        })
        .join('\n');
    case 'blockquote': {
      const body = (node.content ?? []).map(renderBlock).filter(Boolean).join('\n\n');
      return body
        .split('\n')
        .map((line) => (line ? `> ${line}` : '>'))
        .join('\n');
    }
    case 'codeBlock': {
      const lang = String(node.attrs?.language ?? '');
      const raw = (node.content ?? []).map(collectRawText).join('');
      const fence = '`'.repeat(Math.max(3, longestBacktickRun(raw) + 1));
      return `${fence}${lang}\n${raw}\n${fence}`;
    }
    case 'callout': {
      const variant = String(
        node.attrs?.variant ?? node.attrs?.calloutType ?? node.attrs?.type ?? 'info',
      );
      const tagMap: Record<string, string> = {
        warning: '[!WARNING]',
        tip: '[!TIP]',
        danger: '[!CAUTION]',
        caution: '[!CAUTION]',
      };
      const tag = tagMap[variant] ?? '[!NOTE]';
      const body = (node.content ?? []).map(renderBlock).filter(Boolean).join('\n\n');
      const lines = [`> ${tag}`];
      if (body) {
        for (const line of body.split('\n')) {
          lines.push(line ? `> ${line}` : '>');
        }
      }
      return lines.join('\n');
    }
    case 'table': {
      const rows = node.content ?? [];
      if (rows.length === 0) return '';
      let maxCols = 0;
      const matrix = rows.map((row) => {
        const cells = (row.content ?? []).map((cell) => {
          const blocks = cell.content ?? [];
          const raw = blocks
            .map((b) =>
              b.type === 'paragraph' ? renderInlines(b.content ?? [], true) : renderBlock(b),
            )
            .join('<br>');
          return raw.replace(/\r?\n/g, '<br>').replace(/\|/g, '\\|');
        });
        maxCols = Math.max(maxCols, cells.length);
        return cells;
      });
      if (maxCols === 0) return '';
      for (const r of matrix) {
        while (r.length < maxCols) r.push('');
      }
      const fmt = (cells: string[]) => `| ${cells.join(' | ')} |`;
      return [
        fmt(matrix[0]),
        fmt(Array.from({ length: maxCols }, () => '---')),
        ...matrix.slice(1).map(fmt),
      ].join('\n');
    }
    case 'image':
      return renderImageNode(node);
    default:
      return collectRawText(node);
  }
}

export function tiptapJsonToMarkdown(contentJson: string): string {
  try {
    return renderBlock(JSON.parse(contentJson) as TipTapNode).trim();
  } catch {
    return contentJson.trim();
  }
}

interface ExportPageNode {
  id: string;
  section_id: string;
  parent_page_id: string | null;
  title: string;
  tags: string[];
  is_pinned: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  content: unknown;
  plain_text: string;
  subpages: ExportPageNode[];
}

function buildExportPageNode(
  store: FallbackNotesStore,
  page: FallbackPageRecord,
): ExportPageNode {
  const children = store.pages
    .filter((p) => p.section_id === page.section_id && p.parent_page_id === page.id)
    .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || a.sort_order - b.sort_order);
  let parsedContent: unknown = page.content_json;
  try {
    parsedContent = JSON.parse(page.content_json);
  } catch {
    // keep raw string
  }
  return {
    id: page.id,
    section_id: page.section_id,
    parent_page_id: page.parent_page_id,
    title: page.title,
    tags: getTagsForPage(store, page.id),
    is_pinned: page.is_pinned,
    sort_order: page.sort_order,
    created_at: page.created_at,
    updated_at: page.updated_at,
    content: parsedContent,
    plain_text: page.plain_text,
    subpages: children.map((c) => buildExportPageNode(store, c)),
  };
}

function renderPageMd(node: ExportPageNode, level: number, out: string[]): void {
  const clamped = Math.min(6, Math.max(1, level));
  const parts = [`${'#'.repeat(clamped)} ${node.title}`];
  if (node.tags.length > 0) {
    parts.push(`Tags: ${node.tags.map((t) => `#${t}`).join(' ')}`);
  }
  const body = renderBlock((node.content ?? {}) as TipTapNode).trim();
  if (body) parts.push(body);
  out.push(parts.join('\n\n'));
  for (const sub of node.subpages) {
    renderPageMd(sub, level + 1, out);
  }
}

export function fallbackExportNotes(input: ExportNotesInput): ExportResultDto {
  const store = readStore();
  const exportedAt = nowIso();

  const buildSectionTree = (sec: SectionDto) => {
    const roots = store.pages
      .filter((p) => p.section_id === sec.id && p.parent_page_id === null)
      .sort((a, b) => Number(b.is_pinned) - Number(a.is_pinned) || a.sort_order - b.sort_order);
    return {
      ...sec,
      pages: roots.map((r) => buildExportPageNode(store, r)),
    };
  };

  if (input.scope === 'page') {
    const page = store.pages.find((p) => p.id === input.id);
    if (!page) throw new Error(`Page '${input.id}' not found`);
    const tree = buildExportPageNode(store, page);
    if (input.format === 'json') {
      return {
        content: JSON.stringify(
          { schema_version: 1, exported_at: exportedAt, scope: 'page', page: tree },
          null,
          2,
        ),
        saved_path: input.dest_path ?? null,
      };
    }
    const out: string[] = [];
    renderPageMd(tree, 1, out);
    return { content: out.join('\n\n'), saved_path: input.dest_path ?? null };
  }

  if (input.scope === 'section') {
    const sec = store.sections.find((s) => s.id === input.id);
    if (!sec) throw new Error(`Section '${input.id}' not found`);
    const tree = buildSectionTree(sec);
    if (input.format === 'json') {
      return {
        content: JSON.stringify(
          { schema_version: 1, exported_at: exportedAt, scope: 'section', section: tree },
          null,
          2,
        ),
        saved_path: input.dest_path ?? null,
      };
    }
    const out = [`# ${tree.title}`];
    tree.pages.forEach((p, idx) => {
      if (idx > 0) out.push('---');
      renderPageMd(p, 2, out);
    });
    return { content: out.join('\n\n'), saved_path: input.dest_path ?? null };
  }

  const nb = store.notebooks.find((n) => n.id === input.id);
  if (!nb) throw new Error(`Notebook '${input.id}' not found`);
  const sections = store.sections
    .filter((s) => s.notebook_id === nb.id)
    .sort((a, b) => a.sort_order - b.sort_order)
    .map(buildSectionTree);

  if (input.format === 'json') {
    return {
      content: JSON.stringify(
        {
          schema_version: 1,
          exported_at: exportedAt,
          scope: 'notebook',
          notebook: { ...nb, sections },
        },
        null,
        2,
      ),
      saved_path: input.dest_path ?? null,
    };
  }

  const out = [`# ${nb.title}`];
  for (const sec of sections) {
    out.push(`## ${sec.title}`);
    sec.pages.forEach((p, idx) => {
      if (idx > 0) out.push('---');
      renderPageMd(p, 3, out);
    });
  }
  return { content: out.join('\n\n'), saved_path: input.dest_path ?? null };
}

export function fallbackListDeletedNotes(): DeletedNotesDto {
  const store = readStore();
  const nbById = new Map(store.notebooks.map((n) => [n.id, n]));
  const secById = new Map(store.sections.map((s) => [s.id, s]));
  const pageById = new Map(store.pages.map((p) => [p.id, p]));

  const notebooks = store.notebooks
    .filter((n) => Boolean(n.deleted_at))
    .map((n) => {
      const secs = store.sections.filter((s) => s.notebook_id === n.id);
      const secIds = new Set(secs.map((s) => s.id));
      const pageCount = store.pages.filter((p) => secIds.has(p.section_id)).length;
      return {
        id: n.id,
        title: n.title,
        color: n.color,
        section_count: secs.length,
        page_count: pageCount,
        deleted_at: n.deleted_at!,
      };
    })
    .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));

  const sections = store.sections
    .filter((s) => Boolean(s.deleted_at) && !nbById.get(s.notebook_id)?.deleted_at)
    .map((s) => ({
      id: s.id,
      notebook_id: s.notebook_id,
      notebook_title: nbById.get(s.notebook_id)?.title ?? 'Notebook',
      title: s.title,
      color: s.color,
      page_count: store.pages.filter((p) => p.section_id === s.id).length,
      deleted_at: s.deleted_at!,
    }))
    .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));

  const pages = store.pages
    .filter((p) => {
      if (!p.deleted_at) return false;
      const sec = secById.get(p.section_id);
      if (!sec || sec.deleted_at) return false;
      const nb = nbById.get(sec.notebook_id);
      if (!nb || nb.deleted_at) return false;
      if (p.parent_page_id && pageById.get(p.parent_page_id)?.deleted_at) return false;
      return true;
    })
    .map((p) => {
      const sec = secById.get(p.section_id)!;
      const nb = nbById.get(sec.notebook_id)!;
      return {
        id: p.id,
        section_id: p.section_id,
        section_title: sec.title,
        notebook_id: nb.id,
        notebook_title: nb.title,
        parent_page_id: p.parent_page_id,
        title: p.title,
        child_count: store.pages.filter((c) => c.parent_page_id === p.id).length,
        deleted_at: p.deleted_at!,
      };
    })
    .sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));

  return { notebooks, sections, pages };
}

export function fallbackRestoreNotebook(id: string): void {
  const store = readStore();
  if (!store.notebooks.some((n) => n.id === id && n.deleted_at)) {
    throw new Error(`Deleted notebook '${id}' not found`);
  }
  const secIds = new Set(store.sections.filter((s) => s.notebook_id === id).map((s) => s.id));
  writeStore({
    ...store,
    notebooks: store.notebooks.map((n) => (n.id === id ? { ...n, deleted_at: null } : n)),
    sections: store.sections.map((s) => (s.notebook_id === id ? { ...s, deleted_at: null } : s)),
    pages: store.pages.map((p) => (secIds.has(p.section_id) ? { ...p, deleted_at: null } : p)),
  });
}

export function fallbackRestoreSection(id: string): void {
  const store = readStore();
  const sec = store.sections.find((s) => s.id === id && s.deleted_at);
  if (!sec) throw new Error(`Deleted section '${id}' not found`);
  writeStore({
    ...store,
    notebooks: store.notebooks.map((n) =>
      n.id === sec.notebook_id ? { ...n, deleted_at: null } : n,
    ),
    sections: store.sections.map((s) => (s.id === id ? { ...s, deleted_at: null } : s)),
    pages: store.pages.map((p) => (p.section_id === id ? { ...p, deleted_at: null } : p)),
  });
}

export function fallbackRestorePage(id: string): void {
  const store = readStore();
  const page = store.pages.find((p) => p.id === id && p.deleted_at);
  if (!page) throw new Error(`Deleted page '${id}' not found`);
  const sec = store.sections.find((s) => s.id === page.section_id);
  const nbId = sec?.notebook_id;
  const toRestore = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of store.pages) {
      if (p.parent_page_id && toRestore.has(p.parent_page_id) && !toRestore.has(p.id)) {
        toRestore.add(p.id);
        changed = true;
      }
    }
  }
  const parentDeleted = Boolean(
    page.parent_page_id && store.pages.find((p) => p.id === page.parent_page_id)?.deleted_at,
  );
  writeStore({
    ...store,
    notebooks: store.notebooks.map((n) => (n.id === nbId ? { ...n, deleted_at: null } : n)),
    sections: store.sections.map((s) =>
      s.id === page.section_id ? { ...s, deleted_at: null } : s,
    ),
    pages: store.pages.map((p) => {
      if (!toRestore.has(p.id)) return p;
      return {
        ...p,
        deleted_at: null,
        parent_page_id: p.id === id && parentDeleted ? null : p.parent_page_id,
      };
    }),
  });
}

export function fallbackPermanentDeleteNotebook(id: string): void {
  const store = readStore();
  const sectionIds = new Set(store.sections.filter((s) => s.notebook_id === id).map((s) => s.id));
  const pageIds = new Set(store.pages.filter((p) => sectionIds.has(p.section_id)).map((p) => p.id));
  writeStore({
    ...store,
    notebooks: store.notebooks.filter((n) => n.id !== id),
    sections: store.sections.filter((s) => s.notebook_id !== id),
    pages: store.pages.filter((p) => !pageIds.has(p.id)),
    page_tags: store.page_tags.filter((pt) => !pageIds.has(pt.page_id)),
  });
}

export function fallbackPermanentDeleteSection(id: string): void {
  const store = readStore();
  const pageIds = new Set(store.pages.filter((p) => p.section_id === id).map((p) => p.id));
  writeStore({
    ...store,
    sections: store.sections.filter((s) => s.id !== id),
    pages: store.pages.filter((p) => p.section_id !== id),
    page_tags: store.page_tags.filter((pt) => !pageIds.has(pt.page_id)),
  });
}

export function fallbackPermanentDeletePage(id: string): void {
  const store = readStore();
  const toDelete = new Set<string>([id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of store.pages) {
      if (p.parent_page_id && toDelete.has(p.parent_page_id) && !toDelete.has(p.id)) {
        toDelete.add(p.id);
        changed = true;
      }
    }
  }
  writeStore({
    ...store,
    pages: store.pages.filter((p) => !toDelete.has(p.id)),
    page_tags: store.page_tags.filter((pt) => !toDelete.has(pt.page_id)),
  });
}

export function fallbackEmptyDeletedNotes(): void {
  const store = readStore();
  const deletedPageIds = new Set(store.pages.filter((p) => p.deleted_at).map((p) => p.id));
  writeStore({
    ...store,
    notebooks: store.notebooks.filter((n) => !n.deleted_at),
    sections: store.sections.filter((s) => !s.deleted_at),
    pages: store.pages.filter((p) => !p.deleted_at),
    page_tags: store.page_tags.filter((pt) => !deletedPageIds.has(pt.page_id)),
  });
}

export function fallbackReorderNotebooks(orderedIds: string[]): void {
  const store = readStore();
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
  writeStore({
    ...store,
    notebooks: store.notebooks.map((n) =>
      orderMap.has(n.id) ? { ...n, sort_order: orderMap.get(n.id)! } : n,
    ),
  });
}

export function fallbackReorderSections(notebookId: string, orderedIds: string[]): void {
  const store = readStore();
  const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
  writeStore({
    ...store,
    sections: store.sections.map((s) =>
      s.notebook_id === notebookId && orderMap.has(s.id)
        ? { ...s, sort_order: orderMap.get(s.id)! }
        : s,
    ),
  });
}

export function fallbackReorderPages(sectionId: string, updates: PageOrderUpdate[]): void {
  const store = readStore();
  const updateMap = new Map(updates.map((u) => [u.id, u]));
  writeStore({
    ...store,
    pages: store.pages.map((p) => {
      if (p.section_id !== sectionId) return p;
      const u = updateMap.get(p.id);
      if (!u) return p;
      return {
        ...p,
        parent_page_id: u.parent_page_id,
        sort_order: u.sort_order,
      };
    }),
  });
}

export function fallbackCopyPageToSection(
  pageId: string,
  targetSectionId: string,
): PageDetailDto {
  const store = readStore();
  const source = store.pages.find((p) => p.id === pageId && !p.deleted_at);
  if (!source) throw new Error(`Page '${pageId}' not found`);
  if (!store.sections.some((s) => s.id === targetSectionId && !s.deleted_at)) {
    throw new Error(`Section '${targetSectionId}' not found`);
  }
  const newTitle =
    source.section_id === targetSectionId ? `${source.title} (Copy)` : source.title;
  const created = fallbackCreatePage({
    section_id: targetSectionId,
    parent_page_id: null,
    title: newTitle,
    content_json: source.content_json,
    plain_text: source.plain_text,
  });
  const tags = getTagsForPage(store, source.id);
  if (tags.length > 0) {
    fallbackSetPageTags(created.id, tags);
  }
  return fallbackGetPage(created.id);
}

export function fallbackMovePageToSection(
  pageId: string,
  targetSectionId: string,
): PageDetailDto {
  const store = readStore();
  const source = store.pages.find((p) => p.id === pageId && !p.deleted_at);
  if (!source) throw new Error(`Page '${pageId}' not found`);
  if (!store.sections.some((s) => s.id === targetSectionId && !s.deleted_at)) {
    throw new Error(`Section '${targetSectionId}' not found`);
  }
  if (source.section_id === targetSectionId) {
    return toPageDetail(store, source);
  }
  const toMove = new Set<string>([pageId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of store.pages) {
      if (!p.deleted_at && p.parent_page_id && toMove.has(p.parent_page_id) && !toMove.has(p.id)) {
        toMove.add(p.id);
        changed = true;
      }
    }
  }
  const now = nowIso();
  const nextPages = store.pages.map((p) => {
    if (!toMove.has(p.id)) return p;
    return {
      ...p,
      section_id: targetSectionId,
      parent_page_id: p.id === pageId ? null : p.parent_page_id,
      updated_at: now,
    };
  });
  writeStore({ ...store, pages: nextPages });
  return fallbackGetPage(pageId);
}
