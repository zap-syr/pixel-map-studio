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

/**
 * Ids of the items whose rectangles intersect the marquee. The marquee may be dragged in any
 * direction (negative width/height); rectangles that only touch it do not count.
 */
export function getItemsInRect(itemRects: readonly ItemRect[], marquee: Rect): string[] {
  const minX = Math.min(marquee.x, marquee.x + marquee.width);
  const maxX = Math.max(marquee.x, marquee.x + marquee.width);
  const minY = Math.min(marquee.y, marquee.y + marquee.height);
  const maxY = Math.max(marquee.y, marquee.y + marquee.height);
  return itemRects
    .filter(
      ({ rect }) => rect.x < maxX && rect.x + rect.width > minX && rect.y < maxY && rect.y + rect.height > minY,
    )
    .map(({ item }) => item.id);
}

/** Bounding rectangle of the given rectangles; null for an empty list. */
export function getSelectionBounds(rects: readonly Rect[]): Rect | null {
  const bounds = getBounds(rects);
  if (!bounds) return null;
  return { x: bounds.minX, y: bounds.minY, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY };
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

/** Caption of a screen on the interactive canvas, worded like the Position fields: "NAME, W x H px, at X, Y". */
export function getScreenCaption(name: string, rect: Rect, bounds: Bounds): string {
  const x = Math.round(rect.x - bounds.minX);
  const y = Math.round(rect.y - bounds.minY);
  return `${name || 'Untitled'}, ${rect.width} x ${rect.height} px, at ${x}, ${y}`;
}

/** Position for a new screen: to the right of the rightmost one, aligned to the top edge of the bounds. */
export function getNextItemPosition(rects: readonly Rect[]): { x: number; y: number } {
  const bounds = getBounds(rects);
  return bounds ? { x: bounds.maxX, y: bounds.minY } : { x: 0, y: 0 };
}

/**
 * Finds the best single-axis snap: compares the moving edges (start/center/end, or only the edges)
 * with the target edges and returns the shift of the closest pair within the threshold.
 */
function snapAxis(
  start: number,
  size: number,
  targets: readonly number[],
  threshold: number,
  edgesOnly: boolean,
): { delta: number; guide: number } | null {
  const moving = edgesOnly ? [start, start + size] : [start, start + size / 2, start + size];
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

/** Lines (canvas coordinates) a dragged screen can snap to. */
export interface SnapTargets {
  x: number[];
  y: number[];
}

/** The canvas origin (0, 0). */
export const ORIGIN_TARGETS: SnapTargets = { x: [0], y: [0] };

/** Largest X or Y typed into the Position fields (far beyond any real wall, well inside the project file limit). */
export const MAX_POSITION_PX = 100_000;

/** Edges and centers of rectangles. */
export function getRectSnapTargets(rects: readonly Rect[]): SnapTargets {
  return {
    x: rects.flatMap((r) => [r.x, r.x + r.width / 2, r.x + r.width]),
    y: rects.flatMap((r) => [r.y, r.y + r.height / 2, r.y + r.height]),
  };
}

/**
 * Every panel division of a screen (including its outer edges).
 * An axis is skipped when its panels are narrower than `minSpacing`, so that
 * the lines do not become so dense that free movement is impossible.
 */
export function getPanelLineTargets(
  rect: Rect,
  panelWidth: number,
  panelHeight: number,
  minSpacing = 0,
): SnapTargets {
  const lines = (start: number, size: number, step: number): number[] => {
    if (!(step > 0) || step < minSpacing) return [];
    const count = Math.round(size / step);
    return Array.from({ length: count + 1 }, (_, k) => start + k * step);
  };
  return { x: lines(rect.x, rect.width, panelWidth), y: lines(rect.y, rect.height, panelHeight) };
}

export function mergeSnapTargets(...parts: readonly SnapTargets[]): SnapTargets {
  return { x: parts.flatMap((p) => p.x), y: parts.flatMap((p) => p.y) };
}

/** Canvas position that gives a screen the requested TL offset relative to the bounds' top-left. */
export function getPositionForOffset(bounds: Bounds, offsetX: number, offsetY: number): { x: number; y: number } {
  return { x: bounds.minX + offsetX, y: bounds.minY + offsetY };
}

/** Smallest x and y over the rectangles (null for an empty list). */
function getMinCorner(rects: readonly Rect[]): { x: number; y: number } | null {
  const bounds = getBounds(rects);
  return bounds ? { x: bounds.minX, y: bounds.minY } : null;
}

/**
 * Position of a selection (a screen or the bounding rect of several) measured from the top-left of the canvas
 * bounds, i.e. what the `TL:x,y` label shows. `others` are the screens that are not selected.
 */
export function getPositionOffset(selection: Rect, others: readonly Rect[]): { x: number; y: number } {
  const min = getMinCorner(others);
  if (!min) return { x: 0, y: 0 };
  return { x: Math.max(0, selection.x - min.x), y: Math.max(0, selection.y - min.y) };
}

/**
 * Shift that puts the selection at the requested position. The target is solved against the screens that stay
 * where they are (the bounds themselves move with the selection), so with m the smallest x of `others` the
 * selection gets x = m + offset. Negative offsets are clamped to 0; without other screens nothing moves
 * (the position is always 0,0).
 */
export function getMoveForPosition(
  selection: Rect,
  others: readonly Rect[],
  offsetX: number,
  offsetY: number,
): { dx: number; dy: number } {
  const min = getMinCorner(others);
  if (!min) return { dx: 0, dy: 0 };
  return {
    dx: min.x + Math.max(0, offsetX) - selection.x,
    dy: min.y + Math.max(0, offsetY) - selection.y,
  };
}

/**
 * A stepper or arrow-key step of the Position fields: a relative move, like the arrow keys on the canvas. (Going
 * through getMoveForPosition would jump the outermost screen next to the others.) Only the way up is limited, so
 * the shown position never passes MAX_POSITION_PX; a step back always returns to the start.
 */
export function limitNudge(position: number, delta: number): number {
  return delta > 0 ? Math.min(delta, Math.max(0, MAX_POSITION_PX - position)) : delta;
}

/**
 * Snaps a dragged rect (its start/center/end on each axis) to the given target lines.
 * Returns the corrected top-left position and the guide lines to display. With `edgesOnly` the center of the
 * dragged rect does not snap.
 */
export function computeSnapToTargets(
  dragged: Rect,
  targets: SnapTargets,
  threshold: number,
  edgesOnly = false,
): SnapResult {
  const snapX = snapAxis(dragged.x, dragged.width, targets.x, threshold, edgesOnly);
  const snapY = snapAxis(dragged.y, dragged.height, targets.y, threshold, edgesOnly);

  return {
    x: dragged.x + (snapX?.delta ?? 0),
    y: dragged.y + (snapY?.delta ?? 0),
    verticalGuides: snapX ? [snapX.guide] : [],
    horizontalGuides: snapY ? [snapY.guide] : [],
  };
}

/** Snaps a dragged rect to the edges and centers of other rects. */
export function computeSnap(dragged: Rect, others: readonly Rect[], threshold: number): SnapResult {
  return computeSnapToTargets(dragged, getRectSnapTargets(others), threshold);
}
