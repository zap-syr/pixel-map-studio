// Frames of the outputs on the stage: one common scale, rows, hit testing and coordinate conversion (pure).
import type { Rect, Size } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';

export interface FrameSpacing {
  /** Between frames of a row and between rows, stage px. */
  gap: number;
  /** Room above a frame for its name and format, stage px. */
  header: number;
}

export const FRAME_SPACING: FrameSpacing = { gap: 28, header: 24 };
/** Spacing of a narrow window. */
export const COMPACT_FRAME_SPACING: FrameSpacing = { gap: 12, header: 20 };

/** Below this width a frame is too narrow for its header, so Fit prefers one more row. */
export const MIN_FRAME_WIDTH = 160;
/** The width that rule looks at is not less than Full HD, so one narrow custom output does not wrap the rest. */
const MIN_REFERENCE_WIDTH = 1920;

type FrameSource = Pick<MediaOutput, 'id' | 'width' | 'height'>;

export interface OutputFrame {
  outputId: string;
  /** The raster of the output, stage px. */
  rect: Rect;
  header: Rect;
}

export interface FrameLayout {
  /** In the order of the outputs. */
  frames: OutputFrame[];
  /** Output ids row by row. */
  rows: string[][];
  width: number;
  height: number;
  /** Stage px per output px. */
  scale: number;
}

/** Outputs next to each other in list order, wrapping before one would pass `width` (stage px). */
function wrap<T extends FrameSource>(outputs: readonly T[], scale: number, width: number, gap: number): T[][] {
  const rows: T[][] = [];
  let used = 0;
  for (const output of outputs) {
    const frame = output.width * scale;
    const row = rows.at(-1);
    // Half a pixel of slack: scaled widths that exactly fill the row must not wrap by rounding
    if (row && used + gap + frame <= width + 0.5) {
      row.push(output);
      used += gap + frame;
    } else {
      rows.push([output]);
      used = frame;
    }
  }
  return rows;
}

/** Frames at a scale in the given rows; the layout starts at 0, 0 with the header of the first row. */
function place(rowsOfOutputs: readonly FrameSource[][], scale: number, spacing: FrameSpacing): FrameLayout {
  const frames: OutputFrame[] = [];
  const rows: string[][] = [];
  let top = 0;
  let total = 0;
  for (const row of rowsOfOutputs) {
    let left = 0;
    let tallest = 0;
    for (const output of row) {
      const rect = { x: left, y: top + spacing.header, width: output.width * scale, height: output.height * scale };
      frames.push({ outputId: output.id, rect, header: { ...rect, y: top, height: spacing.header } });
      left += rect.width + spacing.gap;
      tallest = Math.max(tallest, rect.height);
    }
    rows.push(row.map((o) => o.id));
    total = Math.max(total, left - spacing.gap);
    top += spacing.header + tallest + spacing.gap;
  }
  return { frames, rows, width: total, height: rows.length > 0 ? top - spacing.gap : 0, scale };
}

/** Frames at a scale, wrapped for `width` (stage px). */
export function layoutFrames(
  outputs: readonly FrameSource[],
  scale: number,
  width: number,
  spacing: FrameSpacing = FRAME_SPACING,
): FrameLayout {
  return place(wrap(outputs, scale, width, spacing.gap), scale, spacing);
}

/** The same rows at another scale: zooming must not move an output to another row. */
export function zoomLayout(
  layout: FrameLayout,
  outputs: readonly FrameSource[],
  scale: number,
  spacing: FrameSpacing = FRAME_SPACING,
): FrameLayout {
  const byId = new Map(outputs.map((o) => [o.id, o]));
  const rows = layout.rows.map((row) => row.flatMap((id) => byId.get(id) ?? []));
  return place(rows, scale, spacing);
}

const MIN_FIT_SCALE = 0.005;
/** Share of the scale Fit gives up for a fuller first row. */
const FIRST_ROW_SCALE_LOSS = 0.05;

/**
 * Scale of "Fit": the fewest rows whose frames are still wide enough for their headers, at the largest
 * scale of that many rows, or a little below it when that puts more frames into the first row (a wall of eight
 * reads as 4, 4, not as 3, 3, 2). A map too big for that gets the largest scale that fits at all.
 */
export function getFitScale(
  outputs: readonly FrameSource[],
  viewport: Size,
  spacing: FrameSpacing = FRAME_SPACING,
  maxScale = 1,
): number {
  if (outputs.length === 0) return maxScale;
  const reference = Math.max(MIN_REFERENCE_WIDTH, Math.min(...outputs.map((o) => o.width)));
  const fits = (scale: number, maxRows: number) => {
    const layout = layoutFrames(outputs, scale, viewport.width, spacing);
    return layout.rows.length <= maxRows && layout.width <= viewport.width + 0.5 && layout.height <= viewport.height + 0.5;
  };
  let best = MIN_FIT_SCALE;
  for (let maxRows = 1; maxRows <= outputs.length; maxRows++) {
    let low = 0;
    let high = maxScale;
    if (fits(maxScale, maxRows)) low = maxScale;
    else {
      for (let i = 0; i < 30; i++) {
        const middle = (low + high) / 2;
        if (fits(middle, maxRows)) low = middle;
        else high = middle;
      }
    }
    if (low * reference >= MIN_FRAME_WIDTH) {
      const inFirstRow = layoutFrames(outputs, low, viewport.width, spacing).rows[0]!.length;
      for (let count = outputs.length; count > inFirstRow; count--) {
        const widths = outputs.slice(0, count).reduce((sum, o) => sum + o.width, 0);
        const scale = Math.min(low, (viewport.width - (count - 1) * spacing.gap) / widths);
        const readable = scale * reference >= MIN_FRAME_WIDTH;
        if (scale >= low * (1 - FIRST_ROW_SCALE_LOSS) && readable && fits(scale, maxRows)) return scale;
      }
      return low;
    }
    best = Math.max(best, low);
  }
  return best;
}

const contains = (r: Rect, p: { x: number; y: number }) =>
  p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

/** The frame (raster or header) under a stage point. */
export function getFrameAt(layout: FrameLayout, point: { x: number; y: number }): OutputFrame | null {
  return layout.frames.find((f) => contains(f.rect, point) || contains(f.header, point)) ?? null;
}

/**
 * Output a dragged rectangle is dropped into: the frame under the pointer, else the one the rectangle covers
 * most, else none (the drop is cancelled, nothing is removed).
 */
export function getDropFrame(layout: FrameLayout, pointer: { x: number; y: number }, dragged: Rect): OutputFrame | null {
  const under = getFrameAt(layout, pointer);
  if (under) return under;
  let best: OutputFrame | null = null;
  let bestArea = 0;
  for (const frame of layout.frames) {
    const { rect } = frame;
    const width = Math.min(rect.x + rect.width, dragged.x + dragged.width) - Math.max(rect.x, dragged.x);
    const height = Math.min(rect.y + rect.height, dragged.y + dragged.height) - Math.max(rect.y, dragged.y);
    const area = Math.max(0, width) * Math.max(0, height);
    if (area > bestArea) {
      best = frame;
      bestArea = area;
    }
  }
  return best;
}

/** Stage point to output pixels of a frame (not rounded). */
export function toOutputPoint(frame: OutputFrame, scale: number, point: { x: number; y: number }) {
  return { x: (point.x - frame.rect.x) / scale, y: (point.y - frame.rect.y) / scale };
}

/** Rectangle in output pixels of a frame to stage px. */
export function toStageRect(frame: OutputFrame, scale: number, rect: Rect): Rect {
  return {
    x: frame.rect.x + rect.x * scale,
    y: frame.rect.y + rect.y * scale,
    width: rect.width * scale,
    height: rect.height * scale,
  };
}
