// What leaves the app for one output: the drawing plan of its PNG and the rows of the printed table (pure).
import type { Rect } from '../../types/canvas';
import type { MediaOutput, SliceRotation } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { formatSpan, getPlacedSlices, getScreenLabel, type PlacedSlice } from './geometry';

/** Arguments of `ctx.transform`; only 0, 1, -1 and integers, so the rotation stays pixel-exact. */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

export interface DrawItem {
  sliceId: string;
  patternId: string;
  /** Part of the pattern, in its own pixels: draw clipped to this. */
  source: Rect;
  /** Where it ends up in the output. */
  destination: Rect;
  rotation: SliceRotation;
  /** Maps pattern pixels to output pixels. */
  matrix: Matrix;
}

export interface OutputDrawPlan {
  width: number;
  height: number;
  /** In drawing order. */
  items: DrawItem[];
}

function getMatrix({ slice, source, rect }: PlacedSlice): Matrix {
  const { x, y } = rect;
  // Position of the source's own top-left, then the linear part moves the screen origin there
  const [a, b, c, d, left, top] = (
    {
      0: [1, 0, 0, 1, x, y],
      90: [0, 1, -1, 0, x + source.height, y],
      180: [-1, 0, 0, -1, x + source.width, y + source.height],
      270: [0, -1, 1, 0, x, y + source.width],
    } as const
  )[slice.rotation];
  // `+ 0` turns -0 into 0
  return [a, b, c, d, left - a * source.x - c * source.y + 0, top - b * source.x - d * source.y + 0];
}

export function getOutputDrawPlan(output: MediaOutput, patterns: readonly PatternConfig[]): OutputDrawPlan {
  return {
    width: output.width,
    height: output.height,
    items: getPlacedSlices(output, patterns).map((placed) => ({
      sliceId: placed.slice.id,
      patternId: placed.pattern.id,
      source: placed.source,
      destination: placed.rect,
      rotation: placed.slice.rotation,
      matrix: getMatrix(placed),
    })),
  };
}

/** The part of the pattern that lands on `rect` of the output: the matrix run backwards. */
export function getSourcePart({ matrix }: Pick<DrawItem, 'matrix'>, rect: Rect): Rect {
  const [a, b, c, d, e, f] = matrix;
  // The linear part only turns and mirrors, so its inverse is its transpose
  const corner = (x: number, y: number) => ({ x: a * (x - e) + b * (y - f), y: c * (x - e) + d * (y - f) });
  const one = corner(rect.x, rect.y);
  const two = corner(rect.x + rect.width, rect.y + rect.height);
  return {
    x: Math.min(one.x, two.x),
    y: Math.min(one.y, two.y),
    width: Math.abs(two.x - one.x),
    height: Math.abs(two.y - one.y),
  };
}

/** Area of the output under any of the rectangles, overlaps counted once. */
function getUsedArea(output: MediaOutput, rects: readonly Rect[]): number {
  const clipped = rects
    .map((r) => ({
      left: Math.max(0, r.x),
      top: Math.max(0, r.y),
      right: Math.min(output.width, r.x + r.width),
      bottom: Math.min(output.height, r.y + r.height),
    }))
    .filter((r) => r.right > r.left && r.bottom > r.top);
  const xs = [...new Set(clipped.flatMap((r) => [r.left, r.right]))].sort((a, b) => a - b);
  let area = 0;
  // Column by column between neighboring edges, the covered heights are merged
  for (let i = 0; i + 1 < xs.length; i++) {
    const left = xs[i]!;
    const right = xs[i + 1]!;
    const spans = clipped.filter((r) => r.left <= left && r.right >= right).sort((a, b) => a.top - b.top);
    let end = 0;
    let covered = 0;
    for (const r of spans) {
      covered += Math.max(0, r.bottom - Math.max(end, r.top));
      end = Math.max(end, r.bottom);
    }
    area += covered * (right - left);
  }
  return area;
}

/** Used share of the output in whole percent; 0 and 100 only when it is really empty or full. */
export function getUsedPercent(output: MediaOutput, patterns: readonly PatternConfig[]): number {
  const used = getUsedArea(
    output,
    getPlacedSlices(output, patterns).map((p) => p.rect),
  );
  const total = output.width * output.height;
  if (used === 0 || used === total) return used === 0 ? 0 : 100;
  return Math.min(99, Math.max(1, Math.round((used / total) * 100)));
}

export interface TableRow {
  sliceId: string;
  no: number;
  screen: string;
  /** "x, y, w, h" in the screen's pixels. */
  source: string;
  /** "W x H, columns a-b, rows c-d". */
  panels: string;
  /** "x, y, w, h" in the output's pixels. */
  destination: string;
  /** "0", "90 clockwise", "180" or "270 clockwise". */
  rotation: string;
}

const formatRect = (r: Rect) => `${r.x}, ${r.y}, ${r.width}, ${r.height}`;

/** Rows of the slice table of an output; the number is the one in the diagram. */
export function getOutputTable(output: MediaOutput, patterns: readonly PatternConfig[]): TableRow[] {
  return getPlacedSlices(output, patterns).map(({ slice, pattern, span, source, rect }, index) => ({
    sliceId: slice.id,
    no: index + 1,
    screen: getScreenLabel(pattern),
    source: formatRect(source),
    panels: `${span.cols} x ${span.rows}, ${formatSpan(span)}`,
    destination: formatRect(rect),
    rotation: slice.rotation % 180 === 0 ? `${slice.rotation}` : `${slice.rotation} clockwise`,
  }));
}
