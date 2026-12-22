/**
 * Layout of the Surfaces stage (no canvas): where the image lies and the brackets around it for projector
 * widths, overlaps, spill and the surface outline. World units are px of the whole image; the overlay is in
 * screen px, so lines and texts keep their size at every zoom.
 */
import type { Size } from '../hooks/useElementSize';
import type { Rect } from '../types/canvas';
import type { SurfaceConfig } from '../types/surface';
import { getProjectorColor, getProjectorName, hasSpill, type SurfaceMetrics } from './projection';
import { getGridAxes } from './projectionLayout';
import { formatMetersShort } from './surfaceText';
import { THEMES } from './themes';
import type { ViewTransform } from './viewZoom';

interface Inset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** With many projectors a seam can lie in the spill; the spill is then measured one step further out. */
function getOuterSpill(metrics: SurfaceMetrics): { x: boolean; y: boolean } {
  const output = metrics.crops[0] ?? metrics;
  const { overlapX: ox, overlapY: oy, surface } = metrics;
  return { x: ox > 0 && output.width - ox < surface.x, y: oy > 0 && output.height - oy < surface.y };
}

/** Room around the image for the brackets and, below, the zoom toolbar. */
export function getStageInset(s: SurfaceConfig, metrics: SurfaceMetrics): Inset {
  if (metrics.simple) return { top: 32, right: 32, bottom: 76, left: 32 };
  const rows = metrics.down > 1 || hasSpill(metrics.spillYM, s.heightM);
  const far = getOuterSpill(metrics);
  return {
    top: metrics.count === 1 ? 40 : metrics.down > 1 ? 58 : 62,
    right: far.y ? 90 : rows ? 60 : 24,
    bottom: far.x ? 128 : 98,
    left: metrics.down > 1 ? 66 : 24,
  };
}

/** The view that shows the whole image and its brackets; scale 0 while the stage is not measured. */
export function getStageFit(size: Size, s: SurfaceConfig, metrics: SurfaceMetrics): ViewTransform {
  if (!(size.width > 0 && size.height > 0)) return { scale: 0, x: 0, y: 0 };
  const { top, right, bottom, left } = getStageInset(s, metrics);
  const width = size.width - left - right;
  const height = size.height - top - bottom;
  const scale = Math.max(1e-4, Math.min(width / metrics.width, height / metrics.height));
  return { scale, x: left + (width - metrics.width * scale) / 2, y: top + (height - metrics.height * scale) / 2 };
}

/** Width of `text` in the font of the overlay. */
export type TextWidth = (text: string) => number;

export interface StagePalette {
  text: string;
  muted: string;
  warning: string;
}

/** A dimension line with end ticks. `from`/`to` run along the axis, `at` is the position across it. */
export interface Bracket {
  axis: 'x' | 'y';
  from: number;
  to: number;
  at: number;
  color: string;
  /** On the line when it fits, else one step below it (to the right of a vertical one); null when neither. */
  label: { text: string; inline: boolean } | null;
}

/** Texts already placed along the same edge. */
type Lane = Array<{ a: number; b: number; inline: boolean }>;

/** The longest text wins that fits and does not cover another one of its lane. */
function placeText(
  width: number,
  middle: number,
  texts: readonly string[],
  measure: TextWidth,
  outside: number,
  lane: Lane,
): Bracket['label'] {
  for (const text of texts) {
    const w = measure(text);
    const inline = w + 28 <= width;
    if (!inline && !(outside && w <= outside)) continue;
    const place = { a: middle - w / 2 - 6, b: middle + w / 2 + 6, inline };
    if (lane.some((q) => q.inline === inline && place.a < q.b && place.b > q.a)) continue;
    lane.push(place);
    return { text, inline };
  }
  return null;
}

/** A color between the theme color and white, so thin lines stay readable on the dark stage. */
export function lighten(hex: string, share: number): string {
  const channel = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - share) + 255 * share);
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
}

export interface SurfaceOverlay {
  /** The whole image on screen. */
  image: Rect;
  /** The surface on screen. */
  surface: Rect;
  /** Light outside the surface, which is dimmed and hatched. */
  spill: boolean;
  /** Thin lines from the column brackets down to the image. */
  guides: Array<{ x: number; from: number; to: number; color: string }>;
  brackets: Bracket[];
}

/**
 * Brackets of a surface with projectors: the width of every column above (two levels, so the shared part is
 * seen twice), the height of every row on the left, spill (a warning, placed first) and the overlaps below
 * and on the right.
 */
export function getSurfaceOverlay(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  view: ViewTransform,
  size: Size,
  palette: StagePalette,
  measure: TextWidth,
): SurfaceOverlay {
  const k = view.scale;
  const X = (x: number) => view.x + x * k;
  const Y = (y: number) => view.y + y * k;
  const output = metrics.crops[0] ?? metrics;
  const { across, down, overlapX, overlapY, mPerPx } = metrics;
  const left = X(0);
  const right = X(metrics.width);
  const top = Y(0);
  const bottom = Y(metrics.height);
  const surface = {
    x: X(metrics.surface.x),
    y: Y(metrics.surface.y),
    width: metrics.surface.width * k,
    height: metrics.surface.height * k,
  };
  const brackets: Bracket[] = [];
  const guides: SurfaceOverlay['guides'] = [];
  const add = (
    axis: 'x' | 'y',
    from: number,
    to: number,
    at: number,
    color: string,
    texts: readonly string[],
    lane: Lane = [],
    outside = 0,
  ) => {
    // A vertical text is read from bottom to top, so along its edge the positions count upwards
    const middle = (axis === 'x' ? 1 : -1) * ((from + to) / 2);
    brackets.push({ axis, from, to, at, color, label: placeText(to - from, middle, texts, measure, outside, lane) });
  };

  const imageWidth = `${formatMetersShort(metrics.outputWidthM)} m`;
  for (let col = 0; col < across; col++) {
    const x1 = X(metrics.crops[col]?.x ?? 0);
    const x2 = x1 + output.width * k;
    const y = top - (col % 2 ? 38 : 16);
    const color =
      down > 1 && s.projectorColors ? palette.muted : lighten(THEMES[getProjectorColor(s, col)].main, 0.25);
    guides.push({ x: x1, from: y, to: top, color }, { x: x2, from: y, to: top, color });
    const name = getProjectorName(s, col);
    add('x', x1, x2, y, color, down > 1 ? [imageWidth] : [`${name}, ${imageWidth}`, name, String(col + 1)]);
  }
  if (down > 1) {
    for (let row = 0; row < down; row++) {
      const y1 = Y(metrics.crops[row * across]?.y ?? 0);
      const height = `${formatMetersShort(metrics.outputHeightM)} m`;
      add('y', y1, y1 + output.height * k, left - (row % 2 ? 44 : 20), palette.muted, [height]);
    }
  }

  const far = getOuterSpill(metrics);
  const spillX = hasSpill(metrics.spillXM, s.widthM);
  const spillY = hasSpill(metrics.spillYM, s.heightM);
  const laneX: Lane = [];
  const laneY: Lane = [];
  // Room for a text next to a short bracket, without leaving the stage
  const space = (a: number, b: number, total: number) => 2 * Math.min((a + b) / 2, total - (a + b) / 2) - 12;
  if (spillX) {
    const t = `${formatMetersShort(metrics.spillXM)} m`;
    const at = bottom + (far.x ? 48 : 16);
    for (const [a, b] of [
      [left, surface.x],
      [surface.x + surface.width, right],
    ] as const) {
      add('x', a, b, at, palette.warning, [`Spill ${t}`, t], far.x ? [] : laneX, space(a, b, size.width));
    }
  }
  if (spillY) {
    const t = `${formatMetersShort(metrics.spillYM)} m`;
    const at = right + (far.y ? 48 : 16);
    for (const [a, b] of [
      [top, surface.y],
      [surface.y + surface.height, bottom],
    ] as const) {
      add('y', a, b, at, palette.warning, [`Spill ${t}`, t], far.y ? [] : laneY, space(a, b, size.height));
    }
  }
  if (overlapX) {
    const t = `${formatMetersShort(overlapX * mPerPx)} m`;
    const pitch = (output.width - overlapX) * k;
    for (let col = 1; col < across; col++) {
      const x1 = X(col * (output.width - overlapX));
      add('x', x1, x1 + overlapX * k, bottom + 16, palette.text, [`Overlap ${t}`, t], laneX, pitch - 8);
    }
  }
  if (overlapY) {
    const t = `${formatMetersShort(overlapY * mPerPx)} m`;
    const pitch = (output.height - overlapY) * k;
    for (let row = 1; row < down; row++) {
      const y1 = Y(row * (output.height - overlapY));
      add('y', y1, y1 + overlapY * k, right + 16, palette.text, [`Overlap ${t}`, t], laneY, pitch - 8);
    }
  }

  return {
    image: { x: left, y: top, width: right - left, height: bottom - top },
    surface,
    spill: spillX || spillY,
    guides,
    brackets,
  };
}

/** Meters from the grid origin under the pointer (screen px), or null outside the image. */
export function getCursorHint(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  view: ViewTransform,
  point: { x: number; y: number },
): string | null {
  if (!(view.scale > 0)) return null;
  const x = (point.x - view.x) / view.scale;
  const y = (point.y - view.y) / view.scale;
  if (x < 0 || y < 0 || x >= metrics.width || y >= metrics.height) return null;
  const axes = getGridAxes(s.origin, metrics.surface);
  const meters = (px: number) => String(+(px * metrics.mPerPx).toFixed(2));
  return `Cursor: x ${meters((x - axes.x) * axes.dx)} m, y ${meters((y - axes.y) * axes.dy)} m`;
}
