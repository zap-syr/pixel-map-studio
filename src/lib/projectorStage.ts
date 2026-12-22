/**
 * Layout of the Projectors stage (no canvas): the outputs in their grid, apart by a gap that keeps its size on
 * screen while they are fitted. World units are px of the outputs.
 */
import type { Size } from '../hooks/useElementSize';
import type { ProjectionView } from '../types/app';
import type { Rect } from '../types/canvas';
import type { SurfaceMetrics } from './projection';
import type { ViewTransform } from './viewZoom';

/** Room above for the names, below for the zoom toolbar. */
const INSET = { top: 44, right: 24, bottom: 68, left: 24 };
/** Gaps between fitted outputs in screen px; in a small stage they give room to the images. */
const GAP_X = { min: 8, max: 28, share: 0.1 };
/** The name line of the output below needs its height. */
const GAP_Y = { min: 28, max: 44, share: 0.25 };

/** Distance between neighboring outputs in world units. */
export interface Gap {
  x: number;
  y: number;
}

export interface OutputLayout {
  /** The outputs in world units, row by row. */
  rects: Rect[];
  gap: Gap;
  /** The view that shows all of them; scale 0 while the stage is not measured. */
  fitView: ViewTransform;
}

/**
 * `held`: the gaps of the moment the user took over the zoom. They depend on the size of the stage, so without
 * them a resize would move the outputs under an unchanged view.
 */
export function getOutputLayout(size: Size, metrics: SurfaceMetrics, held?: Gap): OutputLayout {
  const output = metrics.crops[0] ?? metrics;
  const { across, down } = metrics;
  if (!(size.width > 0 && size.height > 0)) {
    return { rects: [], gap: { x: 0, y: 0 }, fitView: { scale: 0, x: 0, y: 0 } };
  }
  const room = {
    width: size.width - INSET.left - INSET.right,
    height: size.height - INSET.top - INSET.bottom,
  };
  const screenGap = (rule: typeof GAP_X, cell: number) => Math.min(rule.max, Math.max(rule.min, cell * rule.share));
  const gapX = screenGap(GAP_X, room.width / across);
  const gapY = screenGap(GAP_Y, room.height / down);
  const scale = Math.max(
    1e-4,
    Math.min(
      (room.width - (across - 1) * gapX) / (across * output.width),
      (room.height - (down - 1) * gapY) / (down * output.height),
    ),
  );
  const gap = held ?? { x: gapX / scale, y: gapY / scale };
  const rects = metrics.crops.map(({ col, row }) => ({
    x: col * (output.width + gap.x),
    y: row * (output.height + gap.y),
    width: output.width,
    height: output.height,
  }));
  const width = across * output.width * scale + (across - 1) * gapX;
  const height = down * output.height * scale + (down - 1) * gapY;
  return {
    rects,
    gap,
    fitView: { scale, x: INSET.left + (room.width - width) / 2, y: INSET.top + (room.height - height) / 2 },
  };
}

/** Names what a manual zoom belongs to: one view of one surface and its geometry. */
export function getStageViewKey(view: ProjectionView, surfaceId: string, metrics: SurfaceMetrics): string {
  const grid = view === 'projectors' ? `|${metrics.across}x${metrics.down}` : '';
  return `${surfaceId}${grid}|${metrics.width}x${metrics.height}`;
}

/** A world rectangle on screen. */
export function toScreen(view: ViewTransform, rect: Rect): Rect {
  return {
    x: view.x + rect.x * view.scale,
    y: view.y + rect.y * view.scale,
    width: rect.width * view.scale,
    height: rect.height * view.scale,
  };
}

/** The output under a screen point, with the pixel of its image there. */
export function hitOutput(
  rects: readonly Rect[],
  view: ViewTransform,
  point: { x: number; y: number },
): { index: number; x: number; y: number } | null {
  if (!(view.scale > 0)) return null;
  const x = (point.x - view.x) / view.scale;
  const y = (point.y - view.y) / view.scale;
  const index = rects.findIndex((r) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height);
  const rect = rects[index];
  return rect ? { index, x: Math.floor(x - rect.x), y: Math.floor(y - rect.y) } : null;
}

/** Ease in and out, 0 to 1. */
function ease(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

export interface SlideFrame {
  /** Where the image of every projector is at this moment. */
  rects: Rect[];
  /** Eased progress, 0 to 1. */
  progress: number;
}

/**
 * The images on their way between two layouts (both in screen px) at time `t` (0 to 1). The size changes by a
 * constant factor per step, so a large zoom difference does not rush at one end.
 */
export function getSlideFrame(from: readonly Rect[], to: readonly Rect[], t: number): SlideFrame {
  const progress = ease(Math.min(1, Math.max(0, t)));
  const between = (a: number, b: number) => a + (b - a) * progress;
  const size = (a: number, b: number) => (a > 0 && b > 0 ? a * (b / a) ** progress : between(a, b));
  const rects = to.map((end, i) => {
    const start = from[i] ?? end;
    return {
      x: between(start.x, end.x),
      y: between(start.y, end.y),
      width: size(start.width, end.width),
      height: size(start.height, end.height),
    };
  });
  return { rects, progress };
}
