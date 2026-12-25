/**
 * Pan and zoom of the output stage (pure). The frames keep a constant gap at every zoom, so the layout does not
 * scale linearly: a zoom holds the point of the output that is under the pointer, not a point of the layout.
 */
import type { Size } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';
import { clampScale, type ViewGesture, type ViewTransform } from '../viewZoom';
import {
  COMPACT_FRAME_SPACING,
  FRAME_SPACING,
  toOutputPoint,
  type FrameLayout,
  type FrameSpacing,
  type OutputFrame,
} from './layout';

export const MIN_OUTPUT_ZOOM = 0.01;
export const MAX_OUTPUT_ZOOM = 8;

/** Below this stage width the frames are spaced as in the narrow window of the boards. */
export const COMPACT_STAGE_WIDTH = 900;

/** Room kept free around the frames by Fit: the buttons above; below, a line under a frame and the zoom toolbar. */
export const FIT_INSETS = { top: 52, bottom: 74, side: 20 } as const;

/** What Fit fits the frames into. */
export function getFitViewport(stage: Size): Size {
  return {
    width: Math.max(1, stage.width - FIT_INSETS.side * 2),
    height: Math.max(1, stage.height - FIT_INSETS.top - FIT_INSETS.bottom),
  };
}

/** The layout in the middle of the free area; a layout larger than it starts at its top-left. */
export function centerLayout(layout: Size, stage: Size, scale: number): ViewTransform {
  const free = getFitViewport(stage);
  return {
    x: Math.round(FIT_INSETS.side + Math.max(0, (free.width - layout.width) / 2)),
    y: Math.round(FIT_INSETS.top + Math.max(0, (free.height - layout.height) / 2)),
    scale,
  };
}

/** How far a layout point is from a frame with its header; 0 inside. */
function distance(frame: OutputFrame, x: number, y: number): number {
  const top = frame.header.y;
  const bottom = frame.rect.y + frame.rect.height;
  const dx = Math.max(frame.rect.x - x, 0, x - (frame.rect.x + frame.rect.width));
  const dy = Math.max(top - y, 0, y - bottom);
  return dx * dx + dy * dy;
}

/**
 * The view at `scale`, with what is under `anchor` (stage px) still under it. `layoutAt` gives the frames at a
 * scale; the offset of the view is where their layout starts on the stage.
 */
export function zoomOutputView(
  view: ViewTransform,
  scale: number,
  anchor: { x: number; y: number },
  layoutAt: (scale: number) => FrameLayout,
): ViewTransform {
  if (!(view.scale > 0) || scale === view.scale) return view;
  const layout = layoutAt(view.scale);
  const local = { x: anchor.x - view.x, y: anchor.y - view.y };
  let nearest: OutputFrame | undefined;
  for (const frame of layout.frames) {
    if (!nearest || distance(frame, local.x, local.y) < distance(nearest, local.x, local.y)) nearest = frame;
  }
  const next = nearest && layoutAt(scale).frames.find((f) => f.outputId === nearest.outputId);
  if (!nearest || !next) {
    const factor = scale / view.scale;
    return { scale, x: anchor.x - local.x * factor, y: anchor.y - local.y * factor };
  }
  const point = toOutputPoint(nearest, view.scale, local);
  return {
    scale,
    x: anchor.x - next.rect.x - point.x * scale,
    y: anchor.y - next.rect.y - point.y * scale,
  };
}

/**
 * A zoom by a factor with the limits of the stage. A view already past a limit is never pushed back by zooming
 * further in that direction, as on the canvas.
 */
export function getZoomScale(current: number, factor: number): number {
  return clampScale(current * factor, Math.min(MIN_OUTPUT_ZOOM, current), Math.max(MAX_OUTPUT_ZOOM, current));
}

/** What a wheel or touchpad gesture does to the view. */
export function applyOutputGesture(
  view: ViewTransform,
  gesture: ViewGesture,
  anchor: { x: number; y: number },
  layoutAt: (scale: number) => FrameLayout,
): ViewTransform {
  if (gesture.kind === 'pan') return { ...view, x: view.x + gesture.dx, y: view.y + gesture.dy };
  return zoomOutputView(view, getZoomScale(view.scale, gesture.factor), anchor, layoutAt);
}

/** The outputs as far as the layout goes: it changes only when one is added, removed, moved or resized. */
export function getLayoutKey(outputs: readonly Pick<MediaOutput, 'id' | 'width' | 'height'>[]): string {
  return outputs.map((o) => `${o.id}:${o.width}x${o.height}`).join(',');
}

export function getStageSpacing(stageWidth: number): FrameSpacing {
  return stageWidth < COMPACT_STAGE_WIDTH ? COMPACT_FRAME_SPACING : FRAME_SPACING;
}
