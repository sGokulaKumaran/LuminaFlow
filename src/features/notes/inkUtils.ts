import type { CanvasStroke } from '../../lib/types';

export interface Point2D {
  x: number;
  y: number;
}

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

/**
 * Converts a polyline of pointer samples into a smooth quadratic Bezier SVG path
 * (OneNote-style smooth ink curve rendering).
 */
export function pointsToSmoothSvgPath(points: Point2D[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x + 0.01} ${p.y + 0.01}`;
  }
  if (points.length === 2) {
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x} ${points[i].y} ${midX} ${midY}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

/**
 * Shortest Euclidean distance from point (px, py) to segment (x1, y1)-(x2, y2).
 */
export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    return Math.hypot(px - x1, py - y1);
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  return Math.hypot(px - projX, py - projY);
}

/**
 * Returns true if any segment or point of `stroke` intersects the circle (cx, cy, radius).
 * Used by OneNote-style Stroke Eraser.
 */
export function strokeIntersectsCircle(
  stroke: CanvasStroke,
  cx: number,
  cy: number,
  radius: number,
): boolean {
  const effectiveR = radius + stroke.width / 2;
  const pts = stroke.points;
  if (pts.length === 0) return false;
  if (pts.length === 1) {
    return Math.hypot(pts[0].x - cx, pts[0].y - cy) <= effectiveR;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    if (
      distanceToSegment(
        cx,
        cy,
        pts[i].x,
        pts[i].y,
        pts[i + 1].x,
        pts[i + 1].y,
      ) <= effectiveR
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Splits/erases segments of `stroke` touched by the circular Point Eraser (cx, cy, radius).
 * Returns 0, 1, or multiple remaining sub-strokes.
 */
export function eraseStrokeByCircle(
  stroke: CanvasStroke,
  cx: number,
  cy: number,
  radius: number,
): CanvasStroke[] {
  const pts = stroke.points;
  if (pts.length === 0) return [];
  const effectiveR = radius + stroke.width * 0.35;

  // Quick reject if stroke doesn't intersect at all
  if (!strokeIntersectsCircle(stroke, cx, cy, radius)) {
    return [stroke];
  }

  // Densify long segments so point-erasing across fast strokes splits cleanly
  const dense: Point2D[] = [];
  const maxStep = Math.max(4, radius * 0.5);
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const dist = Math.hypot(curr.x - prev.x, curr.y - prev.y);
      if (dist > maxStep) {
        const steps = Math.ceil(dist / maxStep);
        for (let s = 1; s < steps; s++) {
          const frac = s / steps;
          dense.push({
            x: prev.x + (curr.x - prev.x) * frac,
            y: prev.y + (curr.y - prev.y) * frac,
          });
        }
      }
    }
    dense.push(pts[i]);
  }

  const keptRuns: Point2D[][] = [];
  let currentRun: Point2D[] = [];

  for (const pt of dense) {
    const inside = Math.hypot(pt.x - cx, pt.y - cy) <= effectiveR;
    if (inside) {
      if (currentRun.length >= 2) {
        keptRuns.push(currentRun);
      }
      currentRun = [];
    } else {
      currentRun.push(pt);
    }
  }
  if (currentRun.length >= 2) {
    keptRuns.push(currentRun);
  }

  if (keptRuns.length === 0) return [];
  if (keptRuns.length === 1 && keptRuns[0].length === dense.length) {
    return [stroke];
  }

  const stamp = Date.now();
  return keptRuns.map((run, idx) => ({
    ...stroke,
    id: idx === 0 ? stroke.id : `${stroke.id}-p${stamp}-${idx}`,
    points: run,
  }));
}

/**
 * Ray-casting point-in-polygon check for Lasso Select.
 */
export function pointInPolygon(pt: Point2D, polygon: Point2D[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Returns true if any point of `stroke` lies inside the lasso polygon.
 */
export function strokeIntersectsLasso(
  stroke: CanvasStroke,
  lassoPolygon: Point2D[],
): boolean {
  if (lassoPolygon.length < 3) return false;
  return stroke.points.some((pt) => pointInPolygon(pt, lassoPolygon));
}

/**
 * Computes the union bounding box of a set of strokes (padded by stroke widths).
 */
export function getStrokesBoundingBox(
  strokes: CanvasStroke[],
): BoundingBox | null {
  if (strokes.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const st of strokes) {
    const pad = Math.max(4, st.width / 2);
    for (const pt of st.points) {
      if (pt.x - pad < minX) minX = pt.x - pad;
      if (pt.y - pad < minY) minY = pt.y - pad;
      if (pt.x + pad > maxX) maxX = pt.x + pad;
      if (pt.y + pad > maxY) maxY = pt.y + pad;
    }
  }

  if (!Number.isFinite(minX)) return null;
  return {
    minX,
    minY,
    maxX,
    maxY,
    width: Math.max(12, maxX - minX),
    height: Math.max(12, maxY - minY),
  };
}
