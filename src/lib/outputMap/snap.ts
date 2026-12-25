// Snapping of a dragged slice in output pixels (pure).
import type { Rect, Size } from '../../types/canvas';
import { computeSnapToTargets, type SnapResult } from '../canvasCalc';
import { clampPosition } from './edit';

/**
 * Where a screen dropped at `point` goes: centered on the pointer and pushed inside the output; on an axis on
 * which it is larger than the output it starts at 0.
 */
export function getDropPosition(point: { x: number; y: number }, size: Size, output: Size) {
  const along = (at: number, length: number, room: number) =>
    clampPosition(Math.min(Math.max(at - length / 2, 0), Math.max(room - length, 0)));
  return { x: along(point.x, size.width, output.width), y: along(point.y, size.height, output.height) };
}

/**
 * Integer position of a dragged slice, snapped with its edges to the edges of the output and of the other
 * slices (not to centers). `threshold` is in output px; `enabled` is false while Alt is held.
 */
export function snapSlicePosition(
  dragged: Rect,
  output: Size,
  others: readonly Rect[],
  threshold: number,
  enabled = true,
): SnapResult {
  const rect = { ...dragged, x: clampPosition(dragged.x), y: clampPosition(dragged.y) };
  if (!enabled) return { x: rect.x, y: rect.y, verticalGuides: [], horizontalGuides: [] };
  const targets = {
    x: [0, output.width, ...others.flatMap((r) => [r.x, r.x + r.width])],
    y: [0, output.height, ...others.flatMap((r) => [r.y, r.y + r.height])],
  };
  return computeSnapToTargets(rect, targets, threshold, true);
}
