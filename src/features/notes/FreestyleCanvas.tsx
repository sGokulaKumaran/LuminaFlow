import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Circle,
  Eraser,
  GripHorizontal,
  Highlighter,
  Link2,
  Minus,
  MousePointer,
  PenTool,
  Plus,
  Square,
  Triangle,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CanvasContainer,
  CanvasShape,
  CanvasShapeKind,
  CanvasStroke,
  InlineAiAction,
  InlineAiResultDto,
  OneNoteCanvasDoc,
  PaperStyle,
} from '../../lib/types';
import { useNotesStore, type InlineAiNotice } from '../../stores/useNotesStore';
import { TipTapEditor } from './TipTapEditor';

type CanvasTool = 'type' | 'pen' | 'highlighter' | 'eraser' | CanvasShapeKind;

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

export function FreestyleCanvas({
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
  const [zoom, setZoom] = useState<number>(1);
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);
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

  const pagesBySection = useNotesStore((s) => s.pagesBySection);
  const activeSectionId = useNotesStore((s) => s.activeSectionId);
  const selectPage = useNotesStore((s) => s.selectPage);
  const sectionPages = activeSectionId
    ? pagesBySection[activeSectionId] ?? []
    : [];

  const canvasRef = useRef<HTMLDivElement>(null);
  const lastPageIdRef = useRef(pageId);

  useEffect(() => {
    if (lastPageIdRef.current !== pageId) {
      lastPageIdRef.current = pageId;
      const parsed = parseCanvasDoc(contentJson);
      setDoc(parsed);
      setActiveContainerId(parsed.containers[0]?.id ?? null);
      setAutoFocusContainerId(null);
      setSelectedShapeId(null);
      setCanvasMenu(null);
    }
  }, [pageId, contentJson]);

  const emitChange = useCallback(
    (next: OneNoteCanvasDoc) => {
      setDoc(next);
      const plainText = next.containers
        .map((c) => extractPlainTextFromDoc(c.content))
        .filter(Boolean)
        .join('\n');
      onChange(JSON.stringify(next), plainText);
    },
    [onChange],
  );

  // Delete selected shape with Delete / Backspace
  useEffect(() => {
    if (!selectedShapeId) return;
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
        setDoc((prev) => {
          const next = {
            ...prev,
            shapes: prev.shapes.filter((s) => s.id !== selectedShapeId),
          };
          const plainText = next.containers
            .map((c) => extractPlainTextFromDoc(c.content))
            .filter(Boolean)
            .join('\n');
          onChange(JSON.stringify(next), plainText);
          return next;
        });
        setSelectedShapeId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedShapeId, onChange]);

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
      setDoc((prev) => {
        const next: OneNoteCanvasDoc = {
          ...prev,
          containers: prev.containers.map((c) =>
            c.id === containerId ? { ...c, content: parsedContent } : c,
          ),
        };
        const plainText = next.containers
          .map((c) => extractPlainTextFromDoc(c.content))
          .filter(Boolean)
          .join('\n');
        onChange(JSON.stringify(next), plainText);
        return next;
      });
    },
    [onChange],
  );

  const startContainerDrag = (
    container: CanvasContainer,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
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
      setDoc((latest) => {
        const dragged = latest.containers.find((c) => c.id === container.id);
        // Shift+Drag over another container merges them (OneNote behavior)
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
            emitChange(mergedDoc);
            setActiveContainerId(target.id);
            return mergedDoc;
          }
        }
        emitChange(latest);
        return latest;
      });
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startContainerResize = (
    container: CanvasContainer,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const origW = container.width;

    const onMove = (ev: MouseEvent) => {
      const nextW = Math.min(
        720,
        Math.max(220, origW + (ev.clientX - startX) / zoom),
      );
      setDoc((prev) => ({
        ...prev,
        containers: prev.containers.map((c) =>
          c.id === container.id ? { ...c, width: nextW } : c,
        ),
      }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setDoc((latest) => {
        emitChange(latest);
        return latest;
      });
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
      setDoc((latest) => {
        emitChange(latest);
        return latest;
      });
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

  const handleCanvasMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    // Only left-click interacts with canvas; right-click opens context menu
    if (e.button !== 0) return;
    if (
      e.target !== canvasRef.current &&
      !(e.target as HTMLElement).dataset.canvasSurface
    ) {
      return;
    }
    setSelectedShapeId(null);
    setCanvasMenu(null);
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);

    if (tool === 'type') {
      createContainerAt(x, y, e.altKey);
      return;
    }

    if (tool === 'pen' || tool === 'highlighter') {
      const isHighlighter = tool === 'highlighter';
      setDrawingStroke({
        id: `st-${Date.now()}`,
        points: [{ x, y }],
        color: activeColor,
        width: isHighlighter ? Math.max(12, strokeWidth * 3) : strokeWidth,
        isHighlighter,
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
    if (!drawingStroke && !drawingShape) return;
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);
    if (drawingStroke) {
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
    if (drawingStroke) {
      if (drawingStroke.points.length > 1) {
        emitChange({
          ...doc,
          strokes: [...doc.strokes, drawingStroke],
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
          ...doc,
          shapes: [...doc.shapes, normalized],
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
          className={isPreview ? 'pointer-events-none' : 'cursor-move'}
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
          className={isPreview ? 'pointer-events-none' : 'cursor-move'}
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
          className={isPreview ? 'pointer-events-none' : 'cursor-move'}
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
          className={isPreview ? 'pointer-events-none' : 'cursor-move'}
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
          {(
            [
              { id: 'type', label: 'Type / Select', icon: MousePointer },
              { id: 'pen', label: 'Pen', icon: PenTool },
              { id: 'highlighter', label: 'Highlighter', icon: Highlighter },
              { id: 'rect', label: 'Rectangle', icon: Square },
              { id: 'circle', label: 'Circle', icon: Circle },
              { id: 'triangle', label: 'Triangle', icon: Triangle },
              { id: 'line', label: 'Line', icon: Minus },
              { id: 'arrow', label: 'Arrow', icon: ArrowUpRight },
              { id: 'eraser', label: 'Eraser', icon: Eraser },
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
                onClick={() => setTool(item.id)}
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
                onClick={() => setActiveColor(color)}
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
            onChange={(e) => setStrokeWidth(Number(e.target.value))}
            className="rounded-md border border-subtle bg-canvas px-1.5 py-0.5 text-[11px] text-ink"
          >
            <option value={2}>2px</option>
            <option value={4}>4px</option>
            <option value={8}>8px</option>
            <option value={16}>16px</option>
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

          <div className="relative">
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

          <div className="relative">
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
        style={{
          backgroundColor: doc.pageColor || undefined,
          ...getPaperStyleCss(doc.paperStyle),
        }}
        className={`relative flex-1 min-h-0 overflow-auto rounded-xl border border-subtle bg-canvas ${
          tool === 'type' ? 'cursor-text' : 'cursor-crosshair'
        }`}
      >
        <div
          data-canvas-surface="true"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
          }}
          className="relative min-h-[1200px] min-w-[1400px]"
        >
          {/* SVG Layer for Shapes & Freehand Ink */}
          <svg
            data-canvas-surface="true"
            className="pointer-events-auto absolute inset-0 h-full w-full"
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

            {doc.strokes.map((st) => (
              <polyline
                key={st.id}
                fill="none"
                stroke={st.color}
                strokeWidth={st.width}
                strokeOpacity={st.isHighlighter ? 0.35 : 1}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={st.points.map((p) => `${p.x},${p.y}`).join(' ')}
                className={tool === 'eraser' ? 'cursor-pointer' : ''}
                onClick={(e) => {
                  if (tool === 'eraser') {
                    e.stopPropagation();
                    emitChange({
                      ...doc,
                      strokes: doc.strokes.filter((x) => x.id !== st.id),
                    });
                  }
                }}
              />
            ))}
            {drawingStroke && (
              <polyline
                fill="none"
                stroke={drawingStroke.color}
                strokeWidth={drawingStroke.width}
                strokeOpacity={drawingStroke.isHighlighter ? 0.35 : 1}
                strokeLinecap="round"
                strokeLinejoin="round"
                points={drawingStroke.points
                  .map((p) => `${p.x},${p.y}`)
                  .join(' ')}
              />
            )}
          </svg>

          {/* Invisible-until-hover/focus OneNote Note Containers */}
          {doc.containers.map((container) => {
            const isActive = activeContainerId === container.id;
            return (
              <div
                key={container.id}
                data-testid={`note-container-${container.id}`}
                onMouseDown={() => {
                  setActiveContainerId(container.id);
                  setSelectedShapeId(null);
                  const pruned = doc.containers.filter(
                    (c) => c.id === container.id || !isContainerEmpty(c),
                  );
                  if (pruned.length !== doc.containers.length) {
                    emitChange({ ...doc, containers: pruned });
                  }
                }}
                onFocus={() => setActiveContainerId(container.id)}
                style={{
                  left: `${container.x}px`,
                  top: `${container.y}px`,
                  width: `${container.width}px`,
                }}
                className={`group absolute rounded-lg border transition-colors ${
                  isActive
                    ? 'border-prism-cyan/50 bg-transparent'
                    : 'border-transparent bg-transparent hover:border-strong/70'
                }`}
              >
                {/* Container Move & Resize Handle Bar */}
                <div
                  className={`flex items-center justify-between px-2 py-0.5 transition-opacity ${
                    isActive
                      ? 'opacity-100'
                      : 'opacity-0 group-hover:opacity-100'
                  }`}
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
                      title="Drag to resize width"
                      onMouseDown={(e) => startContainerResize(container, e)}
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

                <div className="px-2 pb-2">
                  <TipTapEditor
                    pageId={`${pageId}:${container.id}`}
                    contentJson={JSON.stringify(container.content)}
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
              </div>
            );
          })}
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
