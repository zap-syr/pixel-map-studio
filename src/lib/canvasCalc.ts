import type { Bounds, CanvasItem, Rect } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getTotalResolution } from './calc';

export interface ItemRect {
  item: CanvasItem;
  rect: Rect;
}

export interface SnapResult {
  x: number;
  y: number;
  /** X positions of vertical guide lines the dragged rect is snapped to. */
  verticalGuides: number[];
  /** Y positions of horizontal guide lines the dragged rect is snapped to. */
  horizontalGuides: number[];
}

/** Rectangle of an item on the canvas; null if its pattern no longer exists. */
export function getItemRect(item: CanvasItem, patterns: readonly PatternConfig[]): Rect | null {
  const pattern = patterns.find((p) => p.id === item.patternId);
  if (!pattern) return null;
  const { width, height } = getTotalResolution(pattern);
  return { x: item.x, y: item.y, width, height };
}

/** Rectangles of all items whose patterns exist. */
export function getItemRects(items: readonly CanvasItem[], patterns: readonly PatternConfig[]): ItemRect[] {
  const result: ItemRect[] = [];
  for (const item of items) {
    const rect = getItemRect(item, patterns);
    if (rect) result.push({ item, rect });
  }
  return result;
}

/** Bounding box of rectangles; null for an empty list. */
export function getBounds(rects: readonly Rect[]): Bounds | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { minX, minY, maxX, maxY };
}

/** Total (enclosing) resolution of the canvas; 0 x 0 when it is empty. */
export function getCanvasResolution(bounds: Bounds | null): { width: number; height: number } {
  if (!bounds) return { width: 0, height: 0 };
  return { width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY };
}

/** Offset label of a screen relative to the top-left corner of the bounds, e.g. "TL:1680,0". */
export function getOffsetLabel(rect: Rect, bounds: Bounds): string {
  return `TL:${Math.round(rect.x - bounds.minX)},${Math.round(rect.y - bounds.minY)}`;
}

/** Position for a new screen: to the right of the rightmost one, aligned to the top edge of the bounds. */
export function getNextItemPosition(rects: readonly Rect[]): { x: number; y: number } {
  const bounds = getBounds(rects);
  return bounds ? { x: bounds.maxX, y: bounds.minY } : { x: 0, y: 0 };
}

/**
 * Finds the best single-axis snap: compares the moving edges (start/center/end)
 * with the target edges and returns the shift of the closest pair within the threshold.
 */
function snapAxis(
  start: number,
  size: number,
  targets: readonly number[],
  threshold: number,
): { delta: number; guide: number } | null {
  const moving = [start, start + size / 2, start + size];
  let best: { delta: number; guide: number } | null = null;
  for (const m of moving) {
    for (const t of targets) {
      const delta = t - m;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, guide: t };
    }
  }
  return best;
}

/**
 * Snaps a dragged rect to the edges and centers of other rects.
 * Returns the corrected top-left position and the guide lines to display.
 */
export function computeSnap(dragged: Rect, others: readonly Rect[], threshold: number): SnapResult {
  const xTargets = others.flatMap((r) => [r.x, r.x + r.width / 2, r.x + r.width]);
  const yTargets = others.flatMap((r) => [r.y, r.y + r.height / 2, r.y + r.height]);

  const snapX = snapAxis(dragged.x, dragged.width, xTargets, threshold);
  const snapY = snapAxis(dragged.y, dragged.height, yTargets, threshold);

  return {
    x: dragged.x + (snapX?.delta ?? 0),
    y: dragged.y + (snapY?.delta ?? 0),
    verticalGuides: snapX ? [snapX.guide] : [],
    horizontalGuides: snapY ? [snapY.guide] : [],
  };
}
