import {
  Component,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Circle,
  Eraser,
  GripHorizontal,
  Highlighter,
  Lasso,
  Link2,
  Minus,
  MousePointer,
  Pencil,
  PenTool,
  Plus,
  Redo2,
  Square,
  Trash2,
  Triangle,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CanvasContainer,
  CanvasShape,
  CanvasShapeKind,
  CanvasStroke,
  InkToolKind,
  InlineAiAction,
  InlineAiResultDto,
  OneNoteCanvasDoc,
  PaperStyle,
} from '../../lib/types';
import { useNotesStore, type InlineAiNotice } from '../../stores/useNotesStore';
import {
  eraseStrokeByCircle,
  getStrokesBoundingBox,
  pointsToSmoothSvgPath,
  strokeIntersectsCircle,
  strokeIntersectsLasso,
  type Point2D,
} from './inkUtils';
import { useDismissablePopover } from '../../hooks/useDismissablePopover';
import { TipTapEditor } from './TipTapEditor';

type CanvasTool =
  | 'type'
  | 'lasso'
  | 'pen'
  | 'pencil'
  | 'highlighter'
  | 'eraser'
  | CanvasShapeKind;
type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';
type EraserMode = 'stroke' | 'point';
type EraserSize = 'small' | 'medium' | 'large';

interface InkPreset {
  id: string;
  label: string;
  kind: InkToolKind;
  color: string;
  width: number;
  opacity: number;
}

const ERASER_RADII: Record<EraserSize, number> = {
  small: 8,
  medium: 16,
  large: 28,
};

const DEFAULT_INK_PRESETS: InkPreset[] = [
  { id: 'pen-cyan', label: 'Cyan Pen', kind: 'pen', color: '#22D3EE', width: 2.5, opacity: 1 },
  { id: 'pen-indigo', label: 'Indigo Pen', kind: 'pen', color: '#4F46E5', width: 2.5, opacity: 1 },
  { id: 'pen-red', label: 'Red Pen', kind: 'pen', color: '#EF4444', width: 2.5, opacity: 1 },
  { id: 'pen-ink', label: 'Ink Pen', kind: 'pen', color: '#F8FAFC', width: 2.5, opacity: 1 },
  { id: 'pencil-amber', label: 'Pencil', kind: 'pencil', color: '#F59E0B', width: 3, opacity: 0.82 },
  { id: 'hl-yellow', label: 'Yellow Highlighter', kind: 'highlighter', color: '#FACC15', width: 18, opacity: 0.38 },
  { id: 'hl-green', label: 'Green Highlighter', kind: 'highlighter', color: '#4ADE80', width: 18, opacity: 0.36 },
  { id: 'hl-pink', label: 'Pink Highlighter', kind: 'highlighter', color: '#F472B6', width: 18, opacity: 0.36 },
];

const INK_COLOR_SWATCHES = [
  '#22D3EE',
  '#4F46E5',
  '#10B981',
  '#FACC15',
  '#F97316',
  '#EF4444',
  '#F472B6',
  '#A855F7',
  '#F8FAFC',
  '#0F172A',
];

// OneNote Outline layout bounds (mirrors Jot::PropertySpace_Jot11 layout limits)
const MIN_CONTAINER_WIDTH = 180;
const MAX_CONTAINER_WIDTH = 1200;
const MIN_CONTAINER_HEIGHT = 72;
const MAX_CONTAINER_HEIGHT = 2000;

// OneNote-style page-level HistoryManager (mirrors Jot::UseHistoryManager / priPropertySetUndo)
const MAX_HISTORY_STEPS = 100;
const TYPING_COALESCE_MS = 500;

interface HistorySnapshot {
  docJson: string;
  activeContainerId: string | null;
}

interface PageHistoryStack {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  lastCoalesceAt: number;
}

const pageHistoryStacks = new Map<string, PageHistoryStack>();

function getPageHistory(pageId: string): PageHistoryStack {
  let stack = pageHistoryStacks.get(pageId);
  if (!stack) {
    stack = { past: [], future: [], lastCoalesceAt: 0 };
    pageHistoryStacks.set(pageId, stack);
  }
  return stack;
}

const NOTE_TAGS = [
  { label: '★ Important', text: '★ [Important] ' },
  { label: '? Question', text: '? [Question] ' },
  { label: '💡 Idea', text: '💡 [Idea] ' },
  { label: '📌 Remember', text: '📌 [Remember] ' },
];

const PAGE_BG_COLORS = [
  { label: 'Default', value: '' },
  { label: 'Slate', value: '#181C24' },
  { label: 'Midnight', value: '#131A2A' },
  { label: 'Forest', value: '#14201B' },
  { label: 'Warm', value: '#221C18' },
];

const CANVAS_COLORS = [
  '#22D3EE',
  '#4F46E5',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#F8FAFC',
];

const DEFAULT_TIPTAP_DOC: Record<string, unknown> = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

function getPaperStyleCss(paperStyle?: PaperStyle): React.CSSProperties {
  if (paperStyle === 'ruled-narrow') {
    return {
      backgroundImage:
        'repeating-linear-gradient(to bottom, transparent 0px, transparent 23px, rgba(148,163,184,0.14) 24px)',
    };
  }
  if (paperStyle === 'ruled-wide') {
    return {
      backgroundImage:
        'repeating-linear-gradient(to bottom, transparent 0px, transparent 35px, rgba(148,163,184,0.14) 36px)',
    };
  }
  if (paperStyle === 'grid-small') {
    return {
      backgroundSize: '20px 20px',
      backgroundImage:
        'linear-gradient(to right, rgba(148,163,184,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.1) 1px, transparent 1px)',
    };
  }
  if (paperStyle === 'grid-large') {
    return {
      backgroundSize: '36px 36px',
      backgroundImage:
        'linear-gradient(to right, rgba(148,163,184,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.12) 1px, transparent 1px)',
    };
  }
  return {};
}

function snapToGrid(val: number, disableSnap: boolean): number {
  if (disableSnap) return Math.max(0, Math.round(val));
  return Math.max(0, Math.round(val / 16) * 16);
}

function extractPlainTextFromDoc(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const rec = node as Record<string, unknown>;
  let out = '';
  if (typeof rec.text === 'string') out += rec.text;
  if (rec.type === 'hardBreak') out += '\n';
  if (Array.isArray(rec.content)) {
    out += rec.content.map(extractPlainTextFromDoc).join(' ');
  }
  return out.trim();
}

function hasRichMediaNodes(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const rec = node as Record<string, unknown>;
  if (
    rec.type === 'image' ||
    rec.type === 'table' ||
    rec.type === 'callout' ||
    rec.type === 'codeBlock'
  ) {
    return true;
  }
  if (Array.isArray(rec.content)) {
    return rec.content.some(hasRichMediaNodes);
  }
  return false;
}

function isContainerEmpty(container: CanvasContainer): boolean {
  return (
    extractPlainTextFromDoc(container.content) === '' &&
    !hasRichMediaNodes(container.content)
  );
}

export function parseCanvasDoc(raw: string): OneNoteCanvasDoc {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (parsed && parsed.type === 'onenote_canvas') {
      return {
        type: 'onenote_canvas',
        containers: Array.isArray(parsed.containers)
          ? (parsed.containers as CanvasContainer[])
          : [],
        shapes: Array.isArray(parsed.shapes)
          ? (parsed.shapes as CanvasShape[])
          : [],
        strokes: Array.isArray(parsed.strokes)
          ? (parsed.strokes as CanvasStroke[])
          : [],
        paperStyle: (parsed.paperStyle as PaperStyle) ?? 'none',
        pageColor: typeof parsed.pageColor === 'string' ? parsed.pageColor : '',
      };
    }
    return {
      type: 'onenote_canvas',
      containers: [
        {
          id: 'c-default',
          x: 24,
          y: 24,
          width: 560,
          content: parsed ?? DEFAULT_TIPTAP_DOC,
        },
      ],
      shapes: [],
      strokes: [],
    };
  } catch {
    return {
      type: 'onenote_canvas',
      containers: [
        {
          id: 'c-default',
          x: 24,
          y: 24,
          width: 560,
          content: DEFAULT_TIPTAP_DOC,
        },
      ],
      shapes: [],
      strokes: [],
    };
  }
}

export interface FreestyleCanvasProps {
  pageId: string;
  contentJson: string;
  onChange: (contentJson: string, plainText: string) => void;
  onInlineAiAction: (
    action: InlineAiAction,
    text: string,
  ) => Promise<InlineAiResultDto | null>;
  inlineAiNotice?: InlineAiNotice | null;
  onDismissNotice?: () => void;
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): { hasError: boolean; message: string } {
    return { hasError: true, message: error?.message || String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('FreestyleCanvas recovered from error:', error, info);
  }

  componentDidUpdate(prevProps: { resetKey: string }): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-subtle bg-canvas p-6 text-center text-xs text-ink-secondary">
          <p className="font-medium text-ink">Canvas recovered from an editor state reset.</p>
          {this.state.message && (
            <p className="max-w-md text-[11px] text-rose-400">{this.state.message}</p>
          )}
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="rounded-lg bg-prism-indigo px-3 py-1.5 text-xs font-medium text-white"
          >
            Reload Canvas
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function FreestyleCanvas(props: FreestyleCanvasProps) {
  return (
    <CanvasErrorBoundary resetKey={props.pageId}>
      <FreestyleCanvasInner key={props.pageId} {...props} />
    </CanvasErrorBoundary>
  );
}

function FreestyleCanvasInner({
  pageId,
  contentJson,
  onChange,
  onInlineAiAction,
  inlineAiNotice,
  onDismissNotice,
}: FreestyleCanvasProps) {
  const [doc, setDoc] = useState<OneNoteCanvasDoc>(() =>
    parseCanvasDoc(contentJson),
  );
  const [tool, setTool] = useState<CanvasTool>('type');
  const [activeColor, setActiveColor] = useState('#22D3EE');
  const [strokeWidth, setStrokeWidth] = useState<number>(2.5);
  const [inkPresets, setInkPresets] = useState<InkPreset[]>(DEFAULT_INK_PRESETS);
  const [activePresetId, setActivePresetId] = useState<string>('pen-cyan');
  const [customizePresetId, setCustomizePresetId] = useState<string | null>(null);
  const [eraserMode, setEraserMode] = useState<EraserMode>('stroke');
  const [eraserSize, setEraserSize] = useState<EraserSize>('medium');
  const [eraserCursor, setEraserCursor] = useState<Point2D | null>(null);
  const [lassoPoints, setLassoPoints] = useState<Point2D[] | null>(null);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<string[]>([]);
  const [zoom, setZoom] = useState<number>(1);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);
  const tagMenuRef = useRef<HTMLDivElement>(null);
  const linkMenuRef = useRef<HTMLDivElement>(null);
  useDismissablePopover(tagMenuOpen, () => setTagMenuOpen(false), tagMenuRef);
  useDismissablePopover(linkMenuOpen, () => setLinkMenuOpen(false), linkMenuRef);
  const [activeContainerId, setActiveContainerId] = useState<string | null>(
    () => parseCanvasDoc(contentJson).containers[0]?.id ?? null,
  );
  const [autoFocusContainerId, setAutoFocusContainerId] = useState<
    string | null
  >(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [drawingShape, setDrawingShape] = useState<CanvasShape | null>(null);
  const [drawingStroke, setDrawingStroke] = useState<CanvasStroke | null>(null);
  const [canvasMenu, setCanvasMenu] = useState<{
    x: number;
    y: number;
    canvasX: number;
    canvasY: number;
  } | null>(null);

  const isErasingRef = useRef(false);
  const eraserBeforeDocRef = useRef<OneNoteCanvasDoc | null>(null);

  const activePreset =
    inkPresets.find((p) => p.id === activePresetId) ?? inkPresets[0];
  const isDrawingOrInkMode = tool !== 'type';

  const pagesBySection = useNotesStore((s) => s.pagesBySection);
  const activeSectionId = useNotesStore((s) => s.activeSectionId);
  const selectPage = useNotesStore((s) => s.selectPage);
  const sectionPages = activeSectionId
    ? pagesBySection[activeSectionId] ?? []
    : [];

  const canvasRef = useRef<HTMLDivElement>(null);
  const lastPageIdRef = useRef(pageId);
  const lastEmittedJsonRef = useRef(contentJson);
  const docRef = useRef(doc);
  docRef.current = doc;
  const activeContainerIdRef = useRef(activeContainerId);
  activeContainerIdRef.current = activeContainerId;

  const [historySyncVersion, setHistorySyncVersion] = useState(0);
  const [, setHistoryTick] = useState(0);

  const historyStack = getPageHistory(pageId);
  const canUndo = historyStack.past.length > 0;
  const canRedo = historyStack.future.length > 0;

  useEffect(() => {
    if (lastPageIdRef.current !== pageId) {
      lastPageIdRef.current = pageId;
      lastEmittedJsonRef.current = contentJson;
      const parsed = parseCanvasDoc(contentJson);
      setDoc(parsed);
      setActiveContainerId(parsed.containers[0]?.id ?? null);
      setAutoFocusContainerId(null);
      setSelectedShapeId(null);
      setHistorySyncVersion((v) => v + 1);
      setCanvasMenu(null);
      setHistoryTick((t) => t + 1);
      return;
    }

    // External update on the SAME page (e.g. Structure Note / Insert into Active Note)
    if (contentJson !== lastEmittedJsonRef.current) {
      const beforeJson = JSON.stringify(docRef.current);
      if (beforeJson !== contentJson) {
        const stack = getPageHistory(pageId);
        stack.past.push({
          docJson: beforeJson,
          activeContainerId: activeContainerIdRef.current,
        });
        if (stack.past.length > MAX_HISTORY_STEPS) {
          stack.past.shift();
        }
        stack.future = [];
        stack.lastCoalesceAt = 0;
      }
      lastEmittedJsonRef.current = contentJson;
      const parsed = parseCanvasDoc(contentJson);
      setDoc(parsed);
      setActiveContainerId(parsed.containers[0]?.id ?? null);
      setHistorySyncVersion((v) => v + 1);
      setHistoryTick((t) => t + 1);
    }
  }, [pageId, contentJson]);

  const emitChange = useCallback(
    (
      next: OneNoteCanvasDoc,
      options?: {
        beforeDoc?: OneNoteCanvasDoc;
        coalesce?: boolean;
        skipHistory?: boolean;
      },
    ) => {
      const nextJson = JSON.stringify(next);
      lastEmittedJsonRef.current = nextJson;
      if (!options?.skipHistory) {
        const beforeJson = JSON.stringify(options?.beforeDoc ?? docRef.current);
        if (beforeJson !== nextJson) {
          const stack = getPageHistory(pageId);
          const now = Date.now();
          const shouldCoalesce =
            options?.coalesce &&
            stack.past.length > 0 &&
            now - stack.lastCoalesceAt < TYPING_COALESCE_MS;

          if (!shouldCoalesce) {
            stack.past.push({
              docJson: beforeJson,
              activeContainerId: activeContainerIdRef.current,
            });
            if (stack.past.length > MAX_HISTORY_STEPS) {
              stack.past.shift();
            }
          }
          stack.future = [];
          stack.lastCoalesceAt = options?.coalesce ? now : 0;
          setHistoryTick((t) => t + 1);
        }
      }

      setDoc(next);
      const plainText = next.containers
        .map((c) => extractPlainTextFromDoc(c.content))
        .filter(Boolean)
        .join('\n');
      onChange(nextJson, plainText);
    },
    [onChange, pageId],
  );

  const handleUndo = useCallback(() => {
    const stack = getPageHistory(pageId);
    if (stack.past.length === 0) return;
    const previous = stack.past.pop()!;
    stack.future.push({
      docJson: JSON.stringify(docRef.current),
      activeContainerId: activeContainerIdRef.current,
    });
    if (stack.future.length > MAX_HISTORY_STEPS) {
      stack.future.shift();
    }
    stack.lastCoalesceAt = 0;

    const restoredDoc = parseCanvasDoc(previous.docJson);
    const restoredActiveId =
      previous.activeContainerId &&
      restoredDoc.containers.some((c) => c.id === previous.activeContainerId)
        ? previous.activeContainerId
        : restoredDoc.containers[0]?.id ?? null;

    setActiveContainerId(restoredActiveId);
    setSelectedShapeId(null);
    setHistorySyncVersion((v) => v + 1);
    setHistoryTick((t) => t + 1);
    emitChange(restoredDoc, { skipHistory: true });
  }, [pageId, emitChange]);

  const handleRedo = useCallback(() => {
    const stack = getPageHistory(pageId);
    if (stack.future.length === 0) return;
    const nextSnap = stack.future.pop()!;
    stack.past.push({
      docJson: JSON.stringify(docRef.current),
      activeContainerId: activeContainerIdRef.current,
    });
    if (stack.past.length > MAX_HISTORY_STEPS) {
      stack.past.shift();
    }
    stack.lastCoalesceAt = 0;

    const restoredDoc = parseCanvasDoc(nextSnap.docJson);
    const restoredActiveId =
      nextSnap.activeContainerId &&
      restoredDoc.containers.some((c) => c.id === nextSnap.activeContainerId)
        ? nextSnap.activeContainerId
        : restoredDoc.containers[0]?.id ?? null;

    setActiveContainerId(restoredActiveId);
    setSelectedShapeId(null);
    setHistorySyncVersion((v) => v + 1);
    setHistoryTick((t) => t + 1);
    emitChange(restoredDoc, { skipHistory: true });
  }, [pageId, emitChange]);

  // Unified page-level Undo / Redo keyboard shortcuts (Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = (e.key ?? '').toLowerCase();
      if (key !== 'z' && key !== 'y') return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      // Let native inputs outside ProseMirror (e.g. page title, search bar) keep native undo
      if (tag === 'input' || tag === 'textarea') {
        return;
      }

      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  // Delete selected shape or lassoed ink strokes with Delete / Backspace
  useEffect(() => {
    if (!selectedShapeId && selectedStrokeIds.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          target?.isContentEditable ||
          target?.closest('.ProseMirror')
        ) {
          return;
        }
        e.preventDefault();
        const prev = docRef.current;
        if (selectedShapeId) {
          emitChange({
            ...prev,
            shapes: prev.shapes.filter((s) => s.id !== selectedShapeId),
          });
          setSelectedShapeId(null);
        } else if (selectedStrokeIds.length > 0) {
          const selectedSet = new Set(selectedStrokeIds);
          emitChange({
            ...prev,
            strokes: prev.strokes.filter((st) => !selectedSet.has(st.id)),
          });
          setSelectedStrokeIds([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedShapeId, selectedStrokeIds, emitChange]);

  // Close canvas right-click menu on outside click
  useEffect(() => {
    if (!canvasMenu) return;
    const close = () => setCanvasMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [canvasMenu]);

  const handleContainerContentChange = useCallback(
    (containerId: string, nextContentJson: string) => {
      let parsedContent: Record<string, unknown> = DEFAULT_TIPTAP_DOC;
      try {
        parsedContent = JSON.parse(nextContentJson) as Record<string, unknown>;
      } catch {
        // fallback
      }
      const prev = docRef.current;
      const next: OneNoteCanvasDoc = {
        ...prev,
        containers: prev.containers.map((c) =>
          c.id === containerId ? { ...c, content: parsedContent } : c,
        ),
      };
      emitChange(next, { coalesce: true });
    },
    [emitChange],
  );

  const startContainerDrag = (
    container: CanvasContainer,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const beforeDoc = docRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = container.x;
    const origY = container.y;

    const onMove = (ev: MouseEvent) => {
      const nextX = snapToGrid(
        origX + (ev.clientX - startX) / zoom,
        ev.altKey,
      );
      const nextY = snapToGrid(
        origY + (ev.clientY - startY) / zoom,
        ev.altKey,
      );
      setDoc((prev) => ({
        ...prev,
        containers: prev.containers.map((c) =>
          c.id === container.id ? { ...c, x: nextX, y: nextY } : c,
        ),
      }));
    };

    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      const latest = docRef.current;
      const dragged = latest.containers.find((c) => c.id === container.id);
      if (ev.shiftKey && dragged) {
        const target = latest.containers.find(
          (c) =>
            c.id !== dragged.id &&
            dragged.x >= c.x - 40 &&
            dragged.x <= c.x + c.width &&
            Math.abs(dragged.y - c.y) < 120,
        );
        if (target) {
          const targetNodes = Array.isArray(target.content.content)
            ? (target.content.content as unknown[])
            : [];
          const draggedNodes = Array.isArray(dragged.content.content)
            ? (dragged.content.content as unknown[])
            : [];
          const mergedDoc: OneNoteCanvasDoc = {
            ...latest,
            containers: latest.containers
              .filter((c) => c.id !== dragged.id)
              .map((c) =>
                c.id === target.id
                  ? {
                      ...c,
                      content: {
                        type: 'doc',
                        content: [...targetNodes, ...draggedNodes],
                      },
                    }
                  : c,
              ),
          };
          emitChange(mergedDoc, { beforeDoc });
          setActiveContainerId(target.id);
          setHistorySyncVersion((v) => v + 1);
          return;
        }
      }
      emitChange(latest, { beforeDoc });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const resetContainerAutoSize = (containerId: string) => {
    const prev = docRef.current;
    emitChange({
      ...prev,
      containers: prev.containers.map((c) =>
        c.id === containerId
          ? { ...c, height: undefined, isSizeSetByUser: false }
          : c,
      ),
    });
  };

  const startContainerResize = (
    container: CanvasContainer,
    dir: ResizeDirection,
    e: ReactMouseEvent<HTMLElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setActiveContainerId(container.id);
    setSelectedShapeId(null);

    const beforeDoc = docRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = container.x;
    const origY = container.y;
    const origW = container.width;

    // Measure actual rendered height when height is still auto-sized
    const hostEl = (e.currentTarget as HTMLElement).closest(
      '[data-container-id]',
    ) as HTMLElement | null;
    const measuredH = hostEl
      ? Math.round(hostEl.getBoundingClientRect().height / zoom)
      : MIN_CONTAINER_HEIGHT;
    const origH = Math.max(MIN_CONTAINER_HEIGHT, container.height ?? measuredH);

    const hasW = dir === 'w' || dir === 'nw' || dir === 'sw';
    const hasE = dir === 'e' || dir === 'ne' || dir === 'se';
    const hasN = dir === 'n' || dir === 'nw' || dir === 'ne';
    const hasS = dir === 's' || dir === 'sw' || dir === 'se';

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      let nextX = origX;
      let nextY = origY;
      let nextW = origW;
      let nextH: number | undefined = container.height;

      if (hasW) {
        const clampedDx = Math.min(origW - MIN_CONTAINER_WIDTH, dx);
        nextX = Math.max(0, Math.round(origX + clampedDx));
        nextW = Math.min(
          MAX_CONTAINER_WIDTH,
          Math.max(MIN_CONTAINER_WIDTH, Math.round(origW - (nextX - origX))),
        );
      } else if (hasE) {
        nextW = Math.min(
          MAX_CONTAINER_WIDTH,
          Math.max(MIN_CONTAINER_WIDTH, Math.round(origW + dx)),
        );
      }

      if (hasN) {
        const clampedDy = Math.min(origH - MIN_CONTAINER_HEIGHT, dy);
        nextY = Math.max(0, Math.round(origY + clampedDy));
        nextH = Math.min(
          MAX_CONTAINER_HEIGHT,
          Math.max(MIN_CONTAINER_HEIGHT, Math.round(origH - (nextY - origY))),
        );
      } else if (hasS) {
        nextH = Math.min(
          MAX_CONTAINER_HEIGHT,
          Math.max(MIN_CONTAINER_HEIGHT, Math.round(origH + dy)),
        );
      }

      setDoc((prev) => ({
        ...prev,
        containers: prev.containers.map((c) =>
          c.id === container.id
            ? {
                ...c,
                x: nextX,
                y: nextY,
                width: nextW,
                ...(nextH !== undefined ? { height: nextH } : {}),
                isSizeSetByUser: true,
              }
            : c,
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      emitChange(docRef.current, { beforeDoc });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startShapeDrag = (
    shape: CanvasShape,
    e: ReactMouseEvent<SVGElement>,
  ) => {
    if (e.button !== 0 || tool !== 'type') return;
    e.stopPropagation();
    setSelectedShapeId(shape.id);
    const beforeDoc = docRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = shape.x;
    const origY = shape.y;

    const onMove = (ev: MouseEvent) => {
      const dx = (ev.clientX - startX) / zoom;
      const dy = (ev.clientY - startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        shapes: prev.shapes.map((s) =>
          s.id === shape.id
            ? { ...s, x: Math.round(origX + dx), y: Math.round(origY + dy) }
            : s,
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      emitChange(docRef.current, { beforeDoc });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const scrollLeft = canvasRef.current?.scrollLeft ?? 0;
    const scrollTop = canvasRef.current?.scrollTop ?? 0;
    if (!rect) return { x: 24, y: 24 };
    return {
      x: Math.max(0, Math.round((clientX - rect.left + scrollLeft) / zoom)),
      y: Math.max(0, Math.round((clientY - rect.top + scrollTop) / zoom)),
    };
  };

  const createContainerAt = (x: number, y: number, disableSnap = false) => {
    const nonEmpty = doc.containers.filter((c) => !isContainerEmpty(c));
    const newContainer: CanvasContainer = {
      id: `c-${Date.now()}`,
      x: snapToGrid(x, disableSnap),
      y: snapToGrid(y, disableSnap),
      width: 420,
      content: DEFAULT_TIPTAP_DOC,
    };
    setActiveContainerId(newContainer.id);
    setAutoFocusContainerId(newContainer.id);
    emitChange({
      ...doc,
      containers: [...nonEmpty, newContainer],
    });
  };

  const applyEraseAt = (x: number, y: number) => {
    const radius = ERASER_RADII[eraserSize];
    setDoc((prev) => {
      let changed = false;
      let nextStrokes: CanvasStroke[];
      if (eraserMode === 'stroke') {
        nextStrokes = prev.strokes.filter((st) => {
          const hit = strokeIntersectsCircle(st, x, y, radius);
          if (hit) changed = true;
          return !hit;
        });
      } else {
        nextStrokes = [];
        for (const st of prev.strokes) {
          const split = eraseStrokeByCircle(st, x, y, radius);
          if (split.length !== 1 || split[0] !== st) {
            changed = true;
          }
          nextStrokes.push(...split);
        }
      }
      if (!changed) return prev;
      return { ...prev, strokes: nextStrokes };
    });
  };

  const startSelectedStrokesDrag = (e: ReactMouseEvent<SVGElement>) => {
    if (e.button !== 0 || selectedStrokeIds.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const beforeDoc = docRef.current;
    const startX = e.clientX;
    const startY = e.clientY;
    const selectedSet = new Set(selectedStrokeIds);
    const origStrokes = new Map(
      beforeDoc.strokes
        .filter((st) => selectedSet.has(st.id))
        .map((st) => [st.id, st.points.map((p) => ({ ...p }))]),
    );

    const onMove = (ev: MouseEvent) => {
      const dx = Math.round((ev.clientX - startX) / zoom);
      const dy = Math.round((ev.clientY - startY) / zoom);
      setDoc((prev) => ({
        ...prev,
        strokes: prev.strokes.map((st) => {
          const origPts = origStrokes.get(st.id);
          if (!origPts) return st;
          return {
            ...st,
            points: origPts.map((p) => ({ x: p.x + dx, y: p.y + dy })),
          };
        }),
      }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      emitChange(docRef.current, { beforeDoc });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleCanvasMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    // Only left-click interacts with canvas; right-click opens context menu
    if (e.button !== 0) return;
    setCustomizePresetId(null);
    setCanvasMenu(null);

    const isSurfaceTarget =
      e.target === canvasRef.current ||
      Boolean((e.target as HTMLElement).dataset.canvasSurface);

    if (tool === 'type') {
      if (!isSurfaceTarget) return;
      setSelectedShapeId(null);
      setSelectedStrokeIds([]);
      const { x, y } = getCanvasCoords(e.clientX, e.clientY);
      createContainerAt(x, y, e.altKey);
      return;
    }

    // In Draw / Eraser / Lasso / Shape modes, interact anywhere over the canvas surface or ink overlay
    if (!isSurfaceTarget) return;
    e.preventDefault();
    setSelectedShapeId(null);
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);

    if (tool === 'eraser') {
      setSelectedStrokeIds([]);
      isErasingRef.current = true;
      eraserBeforeDocRef.current = docRef.current;
      setEraserCursor({ x, y });
      applyEraseAt(x, y);
      return;
    }

    if (tool === 'lasso') {
      setSelectedStrokeIds([]);
      setLassoPoints([{ x, y }]);
      return;
    }

    if (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') {
      setSelectedStrokeIds([]);
      const isHighlighter = tool === 'highlighter';
      setDrawingStroke({
        id: `st-${Date.now()}`,
        points: [{ x, y }],
        color: activeColor,
        width: strokeWidth,
        isHighlighter,
        toolKind: tool,
        opacity: isHighlighter
          ? activePreset.opacity
          : tool === 'pencil'
            ? 0.82
            : 1,
      });
      return;
    }

    if (
      tool === 'rect' ||
      tool === 'circle' ||
      tool === 'triangle' ||
      tool === 'line' ||
      tool === 'arrow'
    ) {
      setSelectedStrokeIds([]);
      setDrawingShape({
        id: `sh-${Date.now()}`,
        kind: tool,
        x,
        y,
        width: 1,
        height: 1,
        color: activeColor,
      });
    }
  };

  const handleCanvasMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (tool === 'eraser') {
      const { x, y } = getCanvasCoords(e.clientX, e.clientY);
      setEraserCursor({ x, y });
      if (isErasingRef.current) {
        applyEraseAt(x, y);
      }
      return;
    }

    if (!drawingStroke && !drawingShape && !lassoPoints) return;
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    if (lassoPoints) {
      setLassoPoints((prev) => (prev ? [...prev, { x, y }] : null));
    } else if (drawingStroke) {
      setDrawingStroke((prev) =>
        prev ? { ...prev, points: [...prev.points, { x, y }] } : null,
      );
    } else if (drawingShape) {
      setDrawingShape((prev) =>
        prev
          ? {
              ...prev,
              width: x - prev.x,
              height: y - prev.y,
            }
          : null,
      );
    }
  };

  const handleCanvasMouseUp = () => {
    if (isErasingRef.current) {
      isErasingRef.current = false;
      if (eraserBeforeDocRef.current) {
        emitChange(docRef.current, { beforeDoc: eraserBeforeDocRef.current });
        eraserBeforeDocRef.current = null;
      }
    }
    if (lassoPoints) {
      if (lassoPoints.length >= 3) {
        const hitIds = docRef.current.strokes
          .filter((st) => strokeIntersectsLasso(st, lassoPoints))
          .map((st) => st.id);
        setSelectedStrokeIds(hitIds);
      }
      setLassoPoints(null);
    }
    if (drawingStroke) {
      if (drawingStroke.points.length >= 1) {
        emitChange({
          ...docRef.current,
          strokes: [...docRef.current.strokes, drawingStroke],
        });
      }
      setDrawingStroke(null);
    }
    if (drawingShape) {
      if (
        Math.abs(drawingShape.width) > 8 ||
        Math.abs(drawingShape.height) > 8
      ) {
        const normalized: CanvasShape = {
          ...drawingShape,
          x:
            drawingShape.width < 0
              ? drawingShape.x + drawingShape.width
              : drawingShape.x,
          y:
            drawingShape.height < 0
              ? drawingShape.y + drawingShape.height
              : drawingShape.y,
          width: Math.abs(drawingShape.width),
          height: Math.abs(drawingShape.height),
        };
        emitChange({
          ...docRef.current,
          shapes: [...docRef.current.shapes, normalized],
        });
      }
      setDrawingShape(null);
    }
  };

  const renderShape = (shape: CanvasShape, isPreview = false) => {
    const selected = shape.id === selectedShapeId;
    const sw = selected ? 3 : 2;
    const onShapeMouseDown = (e: ReactMouseEvent<SVGElement>) => {
      if (tool === 'eraser') {
        e.stopPropagation();
        emitChange({
          ...doc,
          shapes: doc.shapes.filter((s) => s.id !== shape.id),
        });
        return;
      }
      startShapeDrag(shape, e);
    };

    const w = Math.max(4, Math.abs(shape.width));
    const h = Math.max(4, Math.abs(shape.height));
    const x = shape.width < 0 ? shape.x + shape.width : shape.x;
    const y = shape.height < 0 ? shape.y + shape.height : shape.y;

    if (shape.kind === 'rect') {
      return (
        <rect
          key={shape.id}
          x={x}
          y={y}
          width={w}
          height={h}
          rx={4}
          fill="transparent"
          stroke={shape.color}
          strokeWidth={sw}
          strokeDasharray={selected ? '4 2' : undefined}
          className={isPreview ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
          onMouseDown={isPreview ? undefined : onShapeMouseDown}
        />
      );
    }
    if (shape.kind === 'circle') {
      return (
        <ellipse
          key={shape.id}
          cx={x + w / 2}
          cy={y + h / 2}
          rx={w / 2}
          ry={h / 2}
          fill="transparent"
          stroke={shape.color}
          strokeWidth={sw}
          strokeDasharray={selected ? '4 2' : undefined}
          className={isPreview ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
          onMouseDown={isPreview ? undefined : onShapeMouseDown}
        />
      );
    }
    if (shape.kind === 'triangle') {
      const pts = `${x + w / 2},${y} ${x + w},${y + h} ${x},${y + h}`;
      return (
        <polygon
          key={shape.id}
          points={pts}
          fill="transparent"
          stroke={shape.color}
          strokeWidth={sw}
          strokeDasharray={selected ? '4 2' : undefined}
          className={isPreview ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
          onMouseDown={isPreview ? undefined : onShapeMouseDown}
        />
      );
    }
    if (shape.kind === 'line' || shape.kind === 'arrow') {
      return (
        <line
          key={shape.id}
          x1={shape.x}
          y1={shape.y}
          x2={shape.x + shape.width}
          y2={shape.y + shape.height}
          stroke={shape.color}
          strokeWidth={sw}
          markerEnd={
            shape.kind === 'arrow' ? 'url(#onenote-arrowhead)' : undefined
          }
          className={isPreview ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
          onMouseDown={isPreview ? undefined : onShapeMouseDown}
        />
      );
    }
    return null;
  };

  return (
    <div
      data-testid="freestyle-canvas-wrapper"
      className="flex flex-1 min-h-0 flex-col gap-2"
    >
      {/* OneNote Draw / Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-subtle bg-surface px-2.5 py-1.5 text-xs">
        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="canvas-undo-btn"
            title="Undo (Ctrl+Z)"
            disabled={!canUndo}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleUndo}
            className="inline-flex items-center rounded-lg px-2 py-1 text-ink-secondary transition-colors hover:bg-elevated hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Undo2 size={13} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            data-testid="canvas-redo-btn"
            title="Redo (Ctrl+Y)"
            disabled={!canRedo}
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleRedo}
            className="inline-flex items-center rounded-lg px-2 py-1 text-ink-secondary transition-colors hover:bg-elevated hover:text-ink disabled:cursor-not-allowed disabled:opacity-35"
          >
            <Redo2 size={13} strokeWidth={1.5} />
          </button>

          <span className="mx-1 h-4 w-px bg-border-subtle" />

          {/* Mode: Type, Lasso Select, Eraser */}
          <button
            type="button"
            title="Type / Select"
            data-testid="canvas-tool-type"
            onClick={() => {
              setTool('type');
              setCustomizePresetId(null);
              setEraserCursor(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
              tool === 'type'
                ? 'bg-prism-indigo text-white'
                : 'text-ink-secondary hover:bg-elevated hover:text-ink'
            }`}
          >
            <MousePointer size={13} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title="Lasso Select Ink"
            data-testid="canvas-tool-lasso"
            onClick={() => {
              setTool('lasso');
              setCustomizePresetId(null);
              setEraserCursor(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
              tool === 'lasso'
                ? 'bg-prism-indigo text-white'
                : 'text-ink-secondary hover:bg-elevated hover:text-ink'
            }`}
          >
            <Lasso size={13} strokeWidth={1.5} />
          </button>
          <button
            type="button"
            title="Eraser (Drag to erase)"
            data-testid="canvas-tool-eraser"
            onClick={() => {
              setTool('eraser');
              setCustomizePresetId(null);
            }}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
              tool === 'eraser'
                ? 'bg-prism-indigo text-white'
                : 'text-ink-secondary hover:bg-elevated hover:text-ink'
            }`}
          >
            <Eraser size={13} strokeWidth={1.5} />
          </button>

          {tool === 'eraser' && (
            <div
              data-testid="eraser-options-bar"
              className="ml-1 inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-1.5 py-0.5 text-[11px]"
            >
              <button
                type="button"
                data-testid="eraser-mode-stroke"
                onClick={() => setEraserMode('stroke')}
                className={`rounded px-1.5 py-0.5 ${
                  eraserMode === 'stroke'
                    ? 'bg-prism-indigo text-white'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Stroke
              </button>
              <button
                type="button"
                data-testid="eraser-mode-point"
                onClick={() => setEraserMode('point')}
                className={`rounded px-1.5 py-0.5 ${
                  eraserMode === 'point'
                    ? 'bg-prism-indigo text-white'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Point
              </button>
              <span className="mx-0.5 h-3 w-px bg-border-subtle" />
              {(['small', 'medium', 'large'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  data-testid={`eraser-size-${sz}`}
                  onClick={() => setEraserSize(sz)}
                  className={`rounded px-1 py-0.5 uppercase ${
                    eraserSize === sz
                      ? 'bg-elevated font-semibold text-prism-cyan'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {sz[0]}
                </button>
              ))}
            </div>
          )}

          <span className="mx-1 h-4 w-px bg-border-subtle" />

          {/* OneNote Customizable Ink Toolbox Presets (Pens, Pencil, Highlighters) */}
          <div className="flex items-center gap-1" data-testid="ink-toolbox">
            {inkPresets.map((preset) => {
              const isSelected =
                (tool === 'pen' || tool === 'pencil' || tool === 'highlighter') &&
                activePresetId === preset.id;
              const PresetIcon =
                preset.kind === 'highlighter'
                  ? Highlighter
                  : preset.kind === 'pencil'
                    ? Pencil
                    : PenTool;
              return (
                <div key={preset.id} className="relative">
                  <button
                    type="button"
                    data-testid={`ink-preset-${preset.id}`}
                    title={`${preset.label} (${preset.width}px) — click again to customize`}
                    onClick={() => {
                      if (isSelected) {
                        setCustomizePresetId((cur) =>
                          cur === preset.id ? null : preset.id,
                        );
                      } else {
                        setActivePresetId(preset.id);
                        setTool(preset.kind);
                        setActiveColor(preset.color);
                        setStrokeWidth(preset.width);
                        setCustomizePresetId(null);
                        setEraserCursor(null);
                      }
                    }}
                    className={`flex flex-col items-center justify-center rounded-lg px-1.5 py-1 transition-colors ${
                      isSelected
                        ? 'bg-elevated ring-1 ring-prism-cyan text-ink'
                        : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                    }`}
                  >
                    <PresetIcon size={13} strokeWidth={1.6} />
                    <span
                      className="mt-0.5 h-1 w-3.5 rounded-full"
                      style={{
                        backgroundColor: preset.color,
                        opacity: preset.kind === 'highlighter' ? 0.75 : 1,
                      }}
                    />
                  </button>

                  {customizePresetId === preset.id && (
                    <div
                      data-testid={`ink-preset-popover-${preset.id}`}
                      onMouseDown={(e) => e.stopPropagation()}
                      className="absolute left-0 top-full z-40 mt-1.5 w-48 rounded-xl border border-strong bg-surface p-2.5 shadow-2xl space-y-2"
                    >
                      <div className="flex items-center justify-between text-[11px] font-semibold text-ink">
                        <span>{preset.label}</span>
                        <span className="text-ink-muted">{preset.width}px</span>
                      </div>
                      <input
                        type="range"
                        min={preset.kind === 'highlighter' ? 10 : 1}
                        max={preset.kind === 'highlighter' ? 36 : 14}
                        step={0.5}
                        value={preset.width}
                        onChange={(e) => {
                          const w = Number(e.target.value);
                          setStrokeWidth(w);
                          setInkPresets((prev) =>
                            prev.map((p) =>
                              p.id === preset.id ? { ...p, width: w } : p,
                            ),
                          );
                        }}
                        className="w-full accent-prism-cyan"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {INK_COLOR_SWATCHES.map((swatch) => (
                          <button
                            key={swatch}
                            type="button"
                            onClick={() => {
                              setActiveColor(swatch);
                              setInkPresets((prev) =>
                                prev.map((p) =>
                                  p.id === preset.id
                                    ? { ...p, color: swatch }
                                    : p,
                                ),
                              );
                            }}
                            style={{ backgroundColor: swatch }}
                            className={`h-5 w-5 rounded-full border transition-transform hover:scale-110 ${
                              preset.color === swatch
                                ? 'border-white ring-2 ring-prism-cyan'
                                : 'border-strong'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <span className="mx-1 h-4 w-px bg-border-subtle" />

          {/* Shapes */}
          {(
            [
              { id: 'rect', label: 'Rectangle', icon: Square },
              { id: 'circle', label: 'Circle', icon: Circle },
              { id: 'triangle', label: 'Triangle', icon: Triangle },
              { id: 'line', label: 'Line', icon: Minus },
              { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tool === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                data-testid={`canvas-tool-${item.id}`}
                onClick={() => {
                  setTool(item.id);
                  setCustomizePresetId(null);
                  setEraserCursor(null);
                }}
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 transition-colors ${
                  active
                    ? 'bg-prism-indigo text-white'
                    : 'text-ink-secondary hover:bg-elevated hover:text-ink'
                }`}
              >
                <Icon size={13} strokeWidth={1.5} />
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">
            {CANVAS_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Canvas color ${color}`}
                onClick={() => {
                  setActiveColor(color);
                  if (
                    tool === 'pen' ||
                    tool === 'pencil' ||
                    tool === 'highlighter'
                  ) {
                    setInkPresets((prev) =>
                      prev.map((p) =>
                        p.id === activePresetId ? { ...p, color } : p,
                      ),
                    );
                  }
                }}
                className={`h-4 w-4 rounded-full border transition-transform hover:scale-110 ${
                  activeColor === color
                    ? 'border-white ring-1 ring-white/60'
                    : 'border-transparent'
                }`}
                style={{ backgroundColor: color }}
              />
            ))}
          </div>

          <select
            aria-label="Stroke width"
            value={strokeWidth}
            onChange={(e) => {
              const nextWidth = Number(e.target.value);
              setStrokeWidth(nextWidth);
              if (
                tool === 'pen' ||
                tool === 'pencil' ||
                tool === 'highlighter'
              ) {
                setInkPresets((prev) =>
                  prev.map((p) =>
                    p.id === activePresetId ? { ...p, width: nextWidth } : p,
                  ),
                );
              }
            }}
            className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[11px] text-ink"
          >
            <option value={1.5}>1.5px</option>
            <option value={2.5}>2.5px</option>
            <option value={3}>3px</option>
            <option value={4}>4px</option>
            <option value={8}>8px</option>
            <option value={14}>14px</option>
            <option value={18}>18px</option>
            <option value={24}>24px</option>
          </select>

          <select
            aria-label="Paper style"
            data-testid="paper-style-select"
            value={doc.paperStyle ?? 'none'}
            onChange={(e) =>
              emitChange({ ...doc, paperStyle: e.target.value as PaperStyle })
            }
            className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[11px] text-ink"
          >
            <option value="none">Blank Paper</option>
            <option value="ruled-narrow">Ruled Narrow</option>
            <option value="ruled-wide">Ruled Wide</option>
            <option value="grid-small">Grid Small</option>
            <option value="grid-large">Grid Large</option>
          </select>

          <select
            aria-label="Page background"
            value={doc.pageColor ?? ''}
            onChange={(e) => emitChange({ ...doc, pageColor: e.target.value })}
            className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[11px] text-ink"
          >
            {PAGE_BG_COLORS.map((bg) => (
              <option key={bg.label} value={bg.value}>
                {bg.label}
              </option>
            ))}
          </select>

          <div ref={tagMenuRef} className="relative">
            <button
              type="button"
              data-testid="note-tag-menu-btn"
              onClick={() => {
                setTagMenuOpen((v) => !v);
                setLinkMenuOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink"
            >
              <Bookmark size={12} />
              <span>Tag</span>
            </button>
            {tagMenuOpen && (
              <div className="absolute right-0 top-full z-30 mt-1 w-40 rounded-xl border border-strong bg-surface p-1 shadow-xl">
                {NOTE_TAGS.map((tag) => (
                  <button
                    key={tag.label}
                    type="button"
                    onClick={() => {
                      const offset = doc.containers.length * 28;
                      const id = `c-${Date.now()}`;
                      setActiveContainerId(id);
                      setAutoFocusContainerId(id);
                      emitChange({
                        ...doc,
                        containers: [
                          ...doc.containers,
                          {
                            id,
                            x: 24 + offset,
                            y: 24 + offset,
                            width: 360,
                            content: {
                              type: 'doc',
                              content: [
                                {
                                  type: 'paragraph',
                                  content: [{ type: 'text', text: tag.text }],
                                },
                              ],
                            },
                          },
                        ],
                      });
                      setTagMenuOpen(false);
                    }}
                    className="flex w-full items-center rounded-lg px-2 py-1.5 text-left text-xs text-ink-secondary hover:bg-elevated hover:text-ink"
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div ref={linkMenuRef} className="relative">
            <button
              type="button"
              data-testid="insert-page-link-btn"
              onClick={() => {
                setLinkMenuOpen((v) => !v);
                setTagMenuOpen(false);
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink"
            >
              <Link2 size={12} />
              <span>Link</span>
            </button>
            {linkMenuOpen && (
              <div className="absolute right-0 top-full z-30 mt-1 max-h-48 w-48 overflow-y-auto rounded-xl border border-strong bg-surface p-1 shadow-xl">
                {sectionPages.filter((p) => p.id !== pageId).length === 0 ? (
                  <div className="px-2 py-1.5 text-[11px] text-ink-muted">
                    No other pages in section
                  </div>
                ) : (
                  sectionPages
                    .filter((p) => p.id !== pageId)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          const offset = doc.containers.length * 28;
                          const id = `c-${Date.now()}`;
                          setActiveContainerId(id);
                          emitChange({
                            ...doc,
                            containers: [
                              ...doc.containers,
                              {
                                id,
                                x: 24 + offset,
                                y: 24 + offset,
                                width: 300,
                                content: {
                                  type: 'doc',
                                  content: [
                                    {
                                      type: 'paragraph',
                                      content: [
                                        {
                                          type: 'text',
                                          text: `[[${p.title || 'Untitled Page'}]]`,
                                        },
                                      ],
                                    },
                                  ],
                                },
                              },
                            ],
                          });
                          setLinkMenuOpen(false);
                        }}
                        className="flex w-full truncate rounded-lg px-2 py-1.5 text-left text-xs text-ink-secondary hover:bg-elevated hover:text-ink"
                      >
                        {p.title || 'Untitled Page'}
                      </button>
                    ))
                )}
              </div>
            )}
          </div>

          <div className="inline-flex items-center gap-0.5 rounded-lg border border-subtle bg-canvas px-1 py-0.5">
            <button
              type="button"
              data-testid="zoom-out-btn"
              onClick={() =>
                setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))
              }
              className="p-0.5 text-ink-muted hover:text-ink"
              title="Zoom out"
            >
              <ZoomOut size={12} />
            </button>
            <button
              type="button"
              data-testid="zoom-reset-btn"
              onClick={() => setZoom(1)}
              className="px-1 text-[10px] font-medium text-ink-secondary hover:text-ink"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              data-testid="zoom-in-btn"
              onClick={() =>
                setZoom((z) => Math.min(2, Number((z + 0.1).toFixed(2))))
              }
              className="p-0.5 text-ink-muted hover:text-ink"
              title="Zoom in"
            >
              <ZoomIn size={12} />
            </button>
          </div>

          <button
            type="button"
            data-testid="add-note-container-btn"
            onClick={() => {
              const offset = doc.containers.length * 32;
              createContainerAt(24 + offset, 24 + offset, true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-subtle bg-canvas px-2 py-1 text-[11px] text-ink-secondary hover:border-prism-cyan hover:text-ink"
          >
            <Plus size={12} />
            <span>Text Box</span>
          </button>
        </div>
      </div>

      {/* Infinite Freestyle Canvas */}
      <div
        ref={canvasRef}
        data-testid="freestyle-canvas"
        data-canvas-surface="true"
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            setZoom((z) =>
              Math.min(
                2,
                Math.max(
                  0.5,
                  Number((z + (e.deltaY < 0 ? 0.1 : -0.1)).toFixed(2)),
                ),
              ),
            );
          }
        }}
        onContextMenu={(e) => {
          if (
            e.target === canvasRef.current ||
            (e.target as HTMLElement).dataset.canvasSurface
          ) {
            e.preventDefault();
            const { x, y } = getCanvasCoords(e.clientX, e.clientY);
            setCanvasMenu({
              x: e.clientX,
              y: e.clientY,
              canvasX: x,
              canvasY: y,
            });
          }
        }}
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        onMouseLeave={() => {
          setEraserCursor(null);
          if (isErasingRef.current) {
            handleCanvasMouseUp();
          }
        }}
        style={{
          backgroundColor: doc.pageColor || undefined,
          ...getPaperStyleCss(doc.paperStyle),
        }}
        className={`relative flex-1 min-h-0 overflow-auto rounded-xl border border-subtle bg-canvas ${
          tool === 'type'
            ? 'cursor-text'
            : tool === 'eraser'
              ? 'cursor-none'
              : 'cursor-crosshair'
        }`}
      >
        <div
          data-canvas-surface="true"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
            minWidth: `${Math.max(
              1400,
              ...doc.containers.map((c) => c.x + c.width + 240),
              ...doc.shapes.map((s) => s.x + Math.abs(s.width) + 240),
            )}px`,
            minHeight: `${Math.max(
              1200,
              ...doc.containers.map((c) => c.y + (c.height ?? 300) + 240),
              ...doc.shapes.map((s) => s.y + Math.abs(s.height) + 240),
            )}px`,
          }}
          className="relative"
        >
          {/* Invisible-until-hover/focus OneNote Note Containers */}
          {doc.containers.map((container) => {
            const isActive = activeContainerId === container.id;
            const handleVisibility = isActive
              ? 'opacity-100'
              : 'opacity-0 group-hover:opacity-100';
            return (
              <div
                key={container.id}
                data-container-id={container.id}
                data-testid={`note-container-${container.id}`}
                onMouseDown={() => {
                  setActiveContainerId(container.id);
                  setSelectedShapeId(null);
                }}
                onFocus={() => setActiveContainerId(container.id)}
                style={{
                  left: `${container.x}px`,
                  top: `${container.y}px`,
                  width: `${container.width}px`,
                  minHeight: container.height
                    ? `${container.height}px`
                    : undefined,
                }}
                className={`group absolute flex flex-col rounded-lg border transition-colors ${
                  isActive
                    ? 'z-10 border-prism-cyan/60 bg-transparent'
                    : 'z-0 border-transparent bg-transparent hover:border-strong/70'
                }`}
              >
                {/* Container Move & Resize Handle Bar */}
                <div
                  className={`flex items-center justify-between px-2 py-0.5 transition-opacity ${handleVisibility}`}
                >
                  <button
                    type="button"
                    title="Drag to move (hold Shift to merge, Alt for free placement)"
                    onMouseDown={(e) => startContainerDrag(container, e)}
                    className="flex flex-1 cursor-grab items-center justify-center py-0.5 text-ink-muted hover:text-ink active:cursor-grabbing"
                  >
                    <GripHorizontal size={14} />
                  </button>
                  <div className="flex items-center gap-1">
                    {(() => {
                      const txt = extractPlainTextFromDoc(container.content);
                      const m = /^\[\[(.+)\]\]$/.exec(txt);
                      const target = m
                        ? sectionPages.find(
                            (p) => (p.title || 'Untitled Page') === m[1],
                          )
                        : undefined;
                      return target ? (
                        <button
                          type="button"
                          onClick={() => void selectPage(target.id)}
                          className="rounded bg-prism-indigo/20 px-1.5 py-0.5 text-[10px] text-prism-cyan hover:bg-prism-indigo/40"
                        >
                          Open →
                        </button>
                      ) : null;
                    })()}
                    <button
                      type="button"
                      title="Drag to resize width (double-click any handle to auto-fit height)"
                      onMouseDown={(e) => startContainerResize(container, 'e', e)}
                      onDoubleClick={() => resetContainerAutoSize(container.id)}
                      className="cursor-ew-resize px-1 text-[10px] text-ink-muted hover:text-prism-cyan"
                    >
                      ↔
                    </button>
                    {doc.containers.length > 1 && (
                      <button
                        type="button"
                        title="Remove text box"
                        onClick={() =>
                          emitChange({
                            ...doc,
                            containers: doc.containers.filter(
                              (c) => c.id !== container.id,
                            ),
                          })
                        }
                        className="text-ink-muted hover:text-rose-400"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex min-h-0 flex-1 flex-col px-2 pb-2">
                  <TipTapEditor
                    pageId={`${pageId}:${container.id}`}
                    contentJson={JSON.stringify(container.content)}
                    compact
                    useExternalHistory
                    externalSyncVersion={historySyncVersion}
                    showToolbar={isActive || doc.containers.length === 1}
                    autoFocus={autoFocusContainerId === container.id}
                    onChange={(nextJson) =>
                      handleContainerContentChange(container.id, nextJson)
                    }
                    onInlineAiAction={onInlineAiAction}
                    inlineAiNotice={inlineAiNotice}
                    onDismissNotice={onDismissNotice}
                  />
                </div>

                {/* 8-Direction Resize Handles (Edges z-20, Corners z-30 — rendered
                    after content so editor DOM never intercepts edge/corner grabs) */}
                <span
                  aria-label="Resize top edge"
                  title="Drag to resize height (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'n', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -top-1 left-2 right-2 z-20 h-2 cursor-ns-resize transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize bottom edge"
                  title="Drag to resize height (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 's', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -bottom-1 left-2 right-2 z-20 h-2 cursor-ns-resize transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize left edge"
                  title="Drag to resize width (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'w', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute bottom-2 -left-1 top-2 z-20 w-2 cursor-ew-resize transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize right edge"
                  title="Drag to resize width (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'e', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute bottom-2 -right-1 top-2 z-20 w-2 cursor-ew-resize transition-opacity ${handleVisibility}`}
                />

                <span
                  aria-label="Resize top-left"
                  title="Drag to resize (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'nw', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -left-1.5 -top-1.5 z-30 h-3 w-3 cursor-nwse-resize rounded-full border border-canvas bg-prism-cyan shadow-sm transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize top-right"
                  title="Drag to resize (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'ne', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -right-1.5 -top-1.5 z-30 h-3 w-3 cursor-nesw-resize rounded-full border border-canvas bg-prism-cyan shadow-sm transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize bottom-left"
                  title="Drag to resize (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'sw', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -bottom-1.5 -left-1.5 z-30 h-3 w-3 cursor-nesw-resize rounded-full border border-canvas bg-prism-cyan shadow-sm transition-opacity ${handleVisibility}`}
                />
                <span
                  aria-label="Resize bottom-right"
                  title="Drag to resize (double-click to auto-fit)"
                  onMouseDown={(e) => startContainerResize(container, 'se', e)}
                  onDoubleClick={() => resetContainerAutoSize(container.id)}
                  className={`absolute -bottom-1.5 -right-1.5 z-30 h-3 w-3 cursor-nwse-resize rounded-full border border-canvas bg-prism-cyan shadow-sm transition-opacity ${handleVisibility}`}
                />
              </div>
            );
          })}

          {/* Interactive Ink & Shape Overlay (z-20: draws over text in ink/eraser/lasso
              modes, pointer-events-none in Type mode so text remains editable underneath) */}
          <svg
            data-canvas-surface="true"
            data-testid="canvas-ink-overlay"
            className={`absolute inset-0 z-20 h-full w-full ${
              isDrawingOrInkMode ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <defs>
              <marker
                id="onenote-arrowhead"
                markerWidth="10"
                markerHeight="7"
                refX="9"
                refY="3.5"
                orient="auto"
              >
                <polygon points="0 0, 10 3.5, 0 7" fill="currentColor" />
              </marker>
            </defs>

            {doc.shapes.map((s) => renderShape(s))}
            {drawingShape && renderShape(drawingShape, true)}

            {doc.strokes.map((st) => {
              const isSelected = selectedStrokeIds.includes(st.id);
              const isHl = st.isHighlighter || st.toolKind === 'highlighter';
              const strokeOpacity =
                st.opacity ?? (isHl ? 0.38 : st.toolKind === 'pencil' ? 0.82 : 1);
              return (
                <path
                  key={st.id}
                  data-testid={`ink-stroke-${st.id}`}
                  d={pointsToSmoothSvgPath(st.points)}
                  fill="none"
                  stroke={st.color}
                  strokeWidth={st.width}
                  strokeOpacity={strokeOpacity}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={
                    isSelected
                      ? { filter: 'drop-shadow(0 0 3px rgba(34,211,238,0.9))' }
                      : undefined
                  }
                />
              );
            })}

            {drawingStroke && (
              <path
                d={pointsToSmoothSvgPath(drawingStroke.points)}
                fill="none"
                stroke={drawingStroke.color}
                strokeWidth={drawingStroke.width}
                strokeOpacity={
                  drawingStroke.opacity ??
                  (drawingStroke.isHighlighter ? 0.38 : 1)
                }
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Live Lasso Selection Loop */}
            {lassoPoints && lassoPoints.length > 1 && (
              <polygon
                points={lassoPoints.map((p) => `${p.x},${p.y}`).join(' ')}
                fill="rgba(34, 211, 238, 0.08)"
                stroke="#22D3EE"
                strokeWidth={1.5}
                strokeDasharray="5 3"
              />
            )}

            {/* Selected Ink Bounding Box (Drag to Move) */}
            {(() => {
              if (selectedStrokeIds.length === 0) return null;
              const selectedSet = new Set(selectedStrokeIds);
              const selectedStrokes = doc.strokes.filter((st) =>
                selectedSet.has(st.id),
              );
              const box = getStrokesBoundingBox(selectedStrokes);
              if (!box) return null;
              return (
                <rect
                  data-testid="lasso-selection-box"
                  x={box.minX - 6}
                  y={box.minY - 6}
                  width={box.width + 12}
                  height={box.height + 12}
                  rx={6}
                  fill="rgba(34, 211, 238, 0.06)"
                  stroke="#22D3EE"
                  strokeWidth={1.5}
                  strokeDasharray="5 3"
                  onMouseDown={startSelectedStrokesDrag}
                  className="pointer-events-auto cursor-move"
                />
              );
            })()}

            {/* Live Circular Eraser Cursor Ring */}
            {tool === 'eraser' && eraserCursor && (
              <circle
                data-testid="eraser-cursor-ring"
                cx={eraserCursor.x}
                cy={eraserCursor.y}
                r={ERASER_RADII[eraserSize]}
                fill={
                  eraserMode === 'point'
                    ? 'rgba(244, 63, 94, 0.12)'
                    : 'rgba(34, 211, 238, 0.1)'
                }
                stroke={eraserMode === 'point' ? '#F43F5E' : '#22D3EE'}
                strokeWidth={1.5}
                strokeDasharray={eraserMode === 'stroke' ? '3 2' : undefined}
                className="pointer-events-none"
              />
            )}
          </svg>

          {/* Floating Recolor / Delete Bar for Lassoed Ink Strokes */}
          {(() => {
            if (selectedStrokeIds.length === 0) return null;
            const selectedSet = new Set(selectedStrokeIds);
            const selectedStrokes = doc.strokes.filter((st) =>
              selectedSet.has(st.id),
            );
            const box = getStrokesBoundingBox(selectedStrokes);
            if (!box) return null;
            return (
              <div
                data-testid="lasso-action-bar"
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  left: `${Math.max(8, box.minX)}px`,
                  top: `${Math.max(8, box.minY - 40)}px`,
                }}
                className="absolute z-30 flex items-center gap-1.5 rounded-xl border border-strong bg-surface px-2 py-1 shadow-xl"
              >
                {CANVAS_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={`Recolor ink ${c}`}
                    onClick={() => {
                      const prev = docRef.current;
                      emitChange({
                        ...prev,
                        strokes: prev.strokes.map((st) =>
                          selectedSet.has(st.id) ? { ...st, color: c } : st,
                        ),
                      });
                    }}
                    style={{ backgroundColor: c }}
                    className="h-4 w-4 rounded-full border border-strong transition-transform hover:scale-110"
                  />
                ))}
                <span className="mx-0.5 h-3.5 w-px bg-border-subtle" />
                <button
                  type="button"
                  data-testid="lasso-delete-btn"
                  title="Delete selected ink (Delete)"
                  onClick={() => {
                    const prev = docRef.current;
                    emitChange({
                      ...prev,
                      strokes: prev.strokes.filter((st) => !selectedSet.has(st.id)),
                    });
                    setSelectedStrokeIds([]);
                  }}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 size={12} />
                  <span>Delete</span>
                </button>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Right-Click Canvas Context Menu */}
      {canvasMenu && (
        <div
          role="menu"
          data-testid="canvas-context-menu"
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            left: `${Math.min(canvasMenu.x, window.innerWidth - 190)}px`,
            top: `${Math.min(canvasMenu.y, window.innerHeight - 160)}px`,
          }}
          className="fixed z-50 w-44 rounded-xl border border-strong bg-surface p-1.5 text-xs shadow-2xl"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              createContainerAt(canvasMenu.canvasX, canvasMenu.canvasY);
              setCanvasMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
          >
            <Plus size={12} />
            <span>New Text Box Here</span>
          </button>
          <div className="my-1 border-t border-subtle" />
          {(
            [
              { id: 'none', label: 'Blank Paper' },
              { id: 'ruled-narrow', label: 'Ruled Narrow' },
              { id: 'grid-small', label: 'Grid Paper' },
            ] as const
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              role="menuitem"
              onClick={() => {
                emitChange({ ...doc, paperStyle: p.id });
                setCanvasMenu(null);
              }}
              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-ink-secondary hover:bg-elevated hover:text-ink"
            >
              {p.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
