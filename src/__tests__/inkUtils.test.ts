import { describe, expect, it } from 'vitest';
import type { CanvasStroke } from '../lib/types';
import {
  distanceToSegment,
  eraseStrokeByCircle,
  getStrokesBoundingBox,
  pointsToSmoothSvgPath,
  strokeIntersectsCircle,
  strokeIntersectsLasso,
} from '../features/notes/inkUtils';

describe('inkUtils (OneNote Ink, Eraser & Lasso geometry)', () => {
  it('generates smooth quadratic Bezier SVG paths', () => {
    expect(pointsToSmoothSvgPath([])).toBe('');
    expect(pointsToSmoothSvgPath([{ x: 10, y: 20 }])).toContain('M 10 20');
    const path = pointsToSmoothSvgPath([
      { x: 0, y: 0 },
      { x: 50, y: 20 },
      { x: 100, y: 0 },
    ]);
    expect(path).toContain('M 0 0');
    expect(path).toContain('Q 50 20');
    expect(path).toContain('L 100 0');
  });

  it('computes accurate point-to-segment distance and circle intersection for Stroke Eraser', () => {
    expect(distanceToSegment(50, 10, 0, 0, 100, 0)).toBeCloseTo(10, 5);
    const stroke: CanvasStroke = {
      id: 'st-1',
      color: '#22D3EE',
      width: 4,
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
      ],
    };
    expect(strokeIntersectsCircle(stroke, 50, 55, 8)).toBe(true);
    expect(strokeIntersectsCircle(stroke, 50, 90, 8)).toBe(false);
  });

  it('splits a stroke into two sub-strokes when Point Eraser crosses the middle', () => {
    const stroke: CanvasStroke = {
      id: 'st-split',
      color: '#EF4444',
      width: 4,
      points: [
        { x: 0, y: 50 },
        { x: 100, y: 50 },
        { x: 200, y: 50 },
      ],
    };
    const remaining = eraseStrokeByCircle(stroke, 100, 50, 16);
    expect(remaining).toHaveLength(2);
    expect(remaining[0].points[0].x).toBe(0);
    expect(remaining[1].points[remaining[1].points.length - 1].x).toBe(200);
  });

  it('detects strokes inside a Lasso polygon and computes bounding box', () => {
    const insideStroke: CanvasStroke = {
      id: 'st-in',
      color: '#22D3EE',
      width: 4,
      points: [
        { x: 40, y: 40 },
        { x: 60, y: 60 },
      ],
    };
    const outsideStroke: CanvasStroke = {
      id: 'st-out',
      color: '#EF4444',
      width: 4,
      points: [
        { x: 300, y: 300 },
        { x: 320, y: 320 },
      ],
    };
    const lasso = [
      { x: 10, y: 10 },
      { x: 100, y: 10 },
      { x: 100, y: 100 },
      { x: 10, y: 100 },
    ];
    expect(strokeIntersectsLasso(insideStroke, lasso)).toBe(true);
    expect(strokeIntersectsLasso(outsideStroke, lasso)).toBe(false);

    const box = getStrokesBoundingBox([insideStroke]);
    expect(box).not.toBeNull();
    expect(box!.minX).toBeLessThanOrEqual(40);
    expect(box!.maxX).toBeGreaterThanOrEqual(60);
  });
});
