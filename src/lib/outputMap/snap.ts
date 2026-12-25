// Snapping of a dragged slice in output pixels (pure).
import type { Rect, Size } from '../../types/canvas';
import { computeSnapToTargets, type SnapResult } from '../canvasCalc';
import { clampPosition } from './edit';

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
