/** Where dragged slices are, while the pointer is down: nothing is stored before the release (pure). */
import { getDropFrame, toOutputPoint, type FrameLayout } from '../../lib/outputMap/layout';
import type { PlacedSlice } from '../../lib/outputMap/geometry';
import { snapSlicePosition } from '../../lib/outputMap/snap';
import type { Rect } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';

/** Snap distance in screen px. */
export const SNAP_SCREEN_PX = 8;

export interface DragSource {
  /** The slices that move; the first is the one under the pointer. */
  ids: string[];
  primary: PlacedSlice;
  /** Output of the primary slice. */
  origin: string;
  /** From the top-left of the primary slice to the pointer, output px. */
  grab: { x: number; y: number };
  /** Pointer at the press, stage px. */
  start: { x: number; y: number };
}

export interface DragState {
  ids: string[];
  /** Output the primary slice is dropped into; null cancels the drop. */
  target: string | null;
  /** Position of the primary slice in the target. */
  x: number;
  y: number;
  /** Movement of several slices, each within its own output. */
  dx: number;
  dy: number;
  /** The dragged slice on the stage while it is over no output. */
  ghost: Rect;
  /** Guide lines in px of the target. */
  vertical: number[];
  horizontal: number[];
}

/**
 * The drag with the pointer at `pointer` (stage px). One slice goes into the output under the pointer; several
 * move by the same distance, each in its own output. Edges snap unless `snap` is off (Alt).
 */
export function getDragState(
  source: DragSource,
  pointer: { x: number; y: number },
  layout: FrameLayout,
  outputs: readonly MediaOutput[],
  placed: ReadonlyMap<string, readonly PlacedSlice[]>,
  snap: boolean,
): DragState {
  const { ids, primary, origin, grab, start } = source;
  const { scale } = layout;
  const { rect } = primary;
  const several = ids.length > 1;
  const ghost = {
    x: pointer.x - grab.x * scale,
    y: pointer.y - grab.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
  const state: DragState = { ids, target: null, x: rect.x, y: rect.y, dx: 0, dy: 0, ghost, vertical: [], horizontal: [] };

  const frame = several ? layout.frames.find((f) => f.outputId === origin) : getDropFrame(layout, pointer, ghost);
  const output = outputs.find((o) => o.id === frame?.outputId);
  if (!frame || !output) return state;

  let dragged: Rect;
  if (several) {
    dragged = { ...rect, x: rect.x + (pointer.x - start.x) / scale, y: rect.y + (pointer.y - start.y) / scale };
  } else {
    const point = toOutputPoint(frame, scale, pointer);
    dragged = { ...rect, x: point.x - grab.x, y: point.y - grab.y };
  }
  const others = (placed.get(output.id) ?? []).filter((p) => !ids.includes(p.slice.id)).map((p) => p.rect);
  const snapped = snapSlicePosition(dragged, output, others, SNAP_SCREEN_PX / scale, snap);
  return {
    ...state,
    target: output.id,
    x: snapped.x,
    y: snapped.y,
    dx: several ? snapped.x - rect.x : 0,
    dy: several ? snapped.y - rect.y : 0,
    vertical: snapped.verticalGuides,
    horizontal: snapped.horizontalGuides,
  };
}
