import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
  GripHorizontal,
  Minus,
  MousePointer,
  PenTool,
  Plus,
  Square,
  Triangle,
  X,
} from 'lucide-react';
import type {
  CanvasContainer,
  CanvasShape,
  CanvasShapeKind,
  CanvasStroke,
  InlineAiAction,
  InlineAiResultDto,
  OneNoteCanvasDoc,
} from '../../lib/types';
import type { InlineAiNotice } from '../../stores/useNotesStore';
import { TipTapEditor } from './TipTapEditor';

type CanvasTool = 'type' | 'pen' | 'eraser' | CanvasShapeKind;

const CANVAS_COLORS = [
  '#22D3EE',
  '#4F46E5',
  '#10B981',
  '#F59E0B',
  '#EF4444',
  '#F8FAFC',
];

const DEFAULT_TIPTAP_DOC = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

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
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [drawingShape, setDrawingShape] = useState<CanvasShape | null>(null);
  const [drawingStroke, setDrawingStroke] = useState<CanvasStroke | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const lastPageIdRef = useRef(pageId);

  useEffect(() => {
    if (lastPageIdRef.current !== pageId) {
      lastPageIdRef.current = pageId;
      setDoc(parseCanvasDoc(contentJson));
      setSelectedShapeId(null);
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
      const nextX = snapToGrid(origX + (ev.clientX - startX), ev.altKey);
      const nextY = snapToGrid(origY + (ev.clientY - startY), ev.altKey);
      setDoc((prev) => ({
        ...prev,
        containers: prev.containers.map((c) =>
          c.id === container.id ? { ...c, x: nextX, y: nextY } : c,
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

  const startContainerResize = (
    container: CanvasContainer,
    e: ReactMouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const origW = container.width;

    const onMove = (ev: MouseEvent) => {
      const nextW = Math.min(720, Math.max(220, origW + (ev.clientX - startX)));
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

  const getCanvasCoords = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const scrollLeft = canvasRef.current?.scrollLeft ?? 0;
    const scrollTop = canvasRef.current?.scrollTop ?? 0;
    if (!rect) return { x: 24, y: 24 };
    return {
      x: Math.max(0, Math.round(clientX - rect.left + scrollLeft)),
      y: Math.max(0, Math.round(clientY - rect.top + scrollTop)),
    };
  };

  const handleCanvasMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (e.target !== canvasRef.current && !(e.target as HTMLElement).dataset.canvasSurface) {
      return;
    }
    setSelectedShapeId(null);
    const { x, y } = getCanvasCoords(e.clientX, e.clientY);

    if (tool === 'type') {
      const newContainer: CanvasContainer = {
        id: `c-${Date.now()}`,
        x: snapToGrid(x, e.altKey),
        y: snapToGrid(y, e.altKey),
        width: 420,
        content: DEFAULT_TIPTAP_DOC,
      };
      emitChange({
        ...doc,
        containers: [...doc.containers, newContainer],
      });
      return;
    }

    if (tool === 'pen') {
      setDrawingStroke({
        id: `st-${Date.now()}`,
        points: [{ x, y }],
        color: activeColor,
        width: 2.5,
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
      if (Math.abs(drawingShape.width) > 8 || Math.abs(drawingShape.height) > 8) {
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
    const strokeWidth = selected ? 2.5 : 2;
    const onClick = (e: ReactMouseEvent) => {
      e.stopPropagation();
      if (tool === 'eraser') {
        emitChange({
          ...doc,
          shapes: doc.shapes.filter((s) => s.id !== shape.id),
        });
      } else {
        setSelectedShapeId(shape.id);
      }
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
          strokeWidth={strokeWidth}
          className={isPreview ? 'pointer-events-none' : 'cursor-pointer'}
          onClick={onClick}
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
          strokeWidth={strokeWidth}
          className={isPreview ? 'pointer-events-none' : 'cursor-pointer'}
          onClick={onClick}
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
          strokeWidth={strokeWidth}
          className={isPreview ? 'pointer-events-none' : 'cursor-pointer'}
          onClick={onClick}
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
          strokeWidth={strokeWidth}
          markerEnd={shape.kind === 'arrow' ? 'url(#onenote-arrowhead)' : undefined}
          className={isPreview ? 'pointer-events-none' : 'cursor-pointer'}
          onClick={onClick}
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

        <div className="flex items-center gap-2">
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

          <button
            type="button"
            data-testid="add-note-container-btn"
            onClick={() => {
              const offset = doc.containers.length * 32;
              emitChange({
                ...doc,
                containers: [
                  ...doc.containers,
                  {
                    id: `c-${Date.now()}`,
                    x: 24 + offset,
                    y: 24 + offset,
                    width: 420,
                    content: DEFAULT_TIPTAP_DOC,
                  },
                ],
              });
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
        onMouseDown={handleCanvasMouseDown}
        onMouseMove={handleCanvasMouseMove}
        onMouseUp={handleCanvasMouseUp}
        className={`relative flex-1 min-h-0 overflow-auto rounded-xl border border-subtle bg-canvas ${
          tool === 'type' ? 'cursor-text' : 'cursor-crosshair'
        }`}
      >
        <div
          data-canvas-surface="true"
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
                strokeLinecap="round"
                strokeLinejoin="round"
                points={drawingStroke.points.map((p) => `${p.x},${p.y}`).join(' ')}
              />
            )}
          </svg>

          {/* Draggable, Width-Resizable Note Containers */}
          {doc.containers.map((container) => (
            <div
              key={container.id}
              data-testid={`note-container-${container.id}`}
              style={{
                left: `${container.x}px`,
                top: `${container.y}px`,
                width: `${container.width}px`,
              }}
              className="group absolute rounded-xl border border-transparent hover:border-strong focus-within:border-prism-cyan/60 bg-surface/60 transition-colors"
            >
              {/* Container Move & Resize Handle Bar */}
              <div className="flex items-center justify-between px-2 py-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <button
                  type="button"
                  title="Drag to move container (hold Alt for free placement)"
                  onMouseDown={(e) => startContainerDrag(container, e)}
                  className="flex flex-1 cursor-grab items-center justify-center py-0.5 text-ink-muted hover:text-ink active:cursor-grabbing"
                >
                  <GripHorizontal size={14} />
                </button>
                <div className="flex items-center gap-1">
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
                  onChange={(nextJson) =>
                    handleContainerContentChange(container.id, nextJson)
                  }
                  onInlineAiAction={onInlineAiAction}
                  inlineAiNotice={inlineAiNotice}
                  onDismissNotice={onDismissNotice}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
