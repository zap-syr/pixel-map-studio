// Geometry of slices: source and destination rectangles, rotation and labels (pure).
import type { Rect, Size } from '../../types/canvas';
import type { MediaOutput, OutputMap, OutputSlice, PanelSpan, SliceRotation } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { joinList } from '../names';

export type Side = 'top' | 'right' | 'bottom' | 'left';

/** The side of the slice in the output where the top of the screen ends up. */
export function getScreenTopSide(rotation: SliceRotation): Side {
  return ({ 0: 'top', 90: 'right', 180: 'bottom', 270: 'left' } as const)[rotation];
}

export function rotateClockwise(rotation: SliceRotation): SliceRotation {
  return ((rotation + 90) % 360) as SliceRotation;
}

/** Where a sub-rectangle of a `size` picture lies after the whole picture is rotated (top-left stays 0, 0). */
export function rotateSubRect(sub: Rect, size: Size, rotation: SliceRotation): Rect {
  const right = size.width - sub.x - sub.width;
  const bottom = size.height - sub.y - sub.height;
  switch (rotation) {
    case 90:
      return { x: bottom, y: sub.x, width: sub.height, height: sub.width };
    case 180:
      return { x: right, y: bottom, width: sub.width, height: sub.height };
    case 270:
      return { x: sub.y, y: right, width: sub.height, height: sub.width };
    default:
      return { ...sub };
  }
}

/**
 * The panels of the slice that the screen still has. A slice reaching beyond a shrunk grid is clipped (the
 * stored one stays, so growing the grid again brings it back); null when nothing is left.
 */
export function getSliceSpan(slice: OutputSlice, pattern: PatternConfig): PanelSpan | null {
  const col = Math.max(1, slice.col);
  const row = Math.max(1, slice.row);
  const cols = Math.min(slice.col + slice.cols - 1, pattern.cols) - col + 1;
  const rows = Math.min(slice.row + slice.rows - 1, pattern.rows) - row + 1;
  return cols > 0 && rows > 0 ? { col, row, cols, rows } : null;
}

/** Rectangle of the panels in the screen's own pixels. */
export function getSpanRect(span: PanelSpan, pattern: PatternConfig): Rect {
  return {
    x: (span.col - 1) * pattern.panelResX,
    y: (span.row - 1) * pattern.panelResY,
    width: span.cols * pattern.panelResX,
    height: span.rows * pattern.panelResY,
  };
}

/** A slice together with everything that follows from its screen. */
export interface PlacedSlice {
  slice: OutputSlice;
  pattern: PatternConfig;
  span: PanelSpan;
  /** In the screen's pixels. */
  source: Rect;
  /** In the output's pixels, after rotation. */
  rect: Rect;
}

export function getPlacedSlice(slice: OutputSlice, pattern: PatternConfig): PlacedSlice | null {
  const span = getSliceSpan(slice, pattern);
  if (!span) return null;
  const source = getSpanRect(span, pattern);
  // Turned as part of the stored slice: what is left after the grid shrank stays where it was, at every rotation
  const stored = getSpanRect(slice, pattern);
  const at = rotateSubRect({ ...source, x: source.x - stored.x, y: source.y - stored.y }, stored, slice.rotation);
  return { slice, pattern, span, source, rect: { ...at, x: slice.x + at.x, y: slice.y + at.y } };
}

/** The slices of an output that show something; those of unknown screens are left out. */
export function getPlacedSlices(output: MediaOutput, patterns: readonly PatternConfig[]): PlacedSlice[] {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  const result: PlacedSlice[] = [];
  for (const slice of output.slices) {
    const pattern = byId.get(slice.patternId);
    const placed = pattern && getPlacedSlice(slice, pattern);
    if (placed) result.push(placed);
  }
  return result;
}

/** The slices with these ids, in the order of the map, each with its output. */
export function findPlacedSlices(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  ids: readonly string[],
): Array<PlacedSlice & { output: MediaOutput }> {
  const wanted = new Set(ids);
  return map.outputs.flatMap((output) =>
    getPlacedSlices(output, patterns)
      .filter((p) => wanted.has(p.slice.id))
      .map((p) => ({ ...p, output })),
  );
}

export function isGridChanged(slice: OutputSlice, pattern: PatternConfig): boolean {
  return slice.grid.cols !== pattern.cols || slice.grid.rows !== pattern.rows;
}

export function getScreenLabel(pattern: PatternConfig): string {
  return pattern.screenName || 'Untitled';
}

const formatRange = (from: number, to: number) => (from === to ? `${from}` : `${from}-${to}`);

/** "column 5", "columns 1-20", "rows 1-3 and 9". */
export function formatLines(noun: 'column' | 'row', ranges: ReadonlyArray<readonly [number, number]>): string {
  const single = ranges.length === 1 && ranges[0]![0] === ranges[0]![1];
  return `${noun}${single ? '' : 's'} ${joinList(ranges.map(([from, to]) => formatRange(from, to)))}`;
}

const columnsOf = (s: PanelSpan) => formatLines('column', [[s.col, s.col + s.cols - 1]]);
const rowsOf = (s: PanelSpan) => formatLines('row', [[s.row, s.row + s.rows - 1]]);

/** "columns 1-4, rows 1-5". */
export function formatSpan(span: PanelSpan): string {
  return `${columnsOf(span)}, ${rowsOf(span)}`;
}

/** Label of a slice on its frame: "MAIN", "MAIN, columns 1-20", "MAIN 1-10, rows 1-5". */
export function getSliceLabel(span: PanelSpan, pattern: PatternConfig): string {
  const name = getScreenLabel(pattern);
  const allCols = span.col === 1 && span.cols === pattern.cols;
  const allRows = span.row === 1 && span.rows === pattern.rows;
  if (allCols && allRows) return name;
  if (allRows) return `${name}, ${columnsOf(span)}`;
  if (allCols) return `${name}, ${rowsOf(span)}`;
  return `${name} ${formatRange(span.col, span.col + span.cols - 1)}, ${rowsOf(span)}`;
}

/** Title of the selected slice, always with both ranges: "IMAG R, columns 1-4, rows 1-5". */
export function getSliceTitle(span: PanelSpan, pattern: PatternConfig): string {
  return `${getScreenLabel(pattern)}, ${formatSpan(span)}`;
}

/** The parts of a rectangle that are outside an output of `size`, without overlapping each other. */
export function getOutsideRects(rect: Rect, size: Size): Rect[] {
  const right = rect.x + rect.width;
  const bottom = rect.y + rect.height;
  const inLeft = Math.max(rect.x, 0);
  const inRight = Math.min(right, size.width);
  const parts = [
    { x: rect.x, y: rect.y, width: Math.min(right, 0) - rect.x, height: rect.height },
    { x: Math.max(rect.x, size.width), y: rect.y, width: right - Math.max(rect.x, size.width), height: rect.height },
    { x: inLeft, y: rect.y, width: inRight - inLeft, height: Math.min(bottom, 0) - rect.y },
    { x: inLeft, y: Math.max(rect.y, size.height), width: inRight - inLeft, height: bottom - Math.max(rect.y, size.height) },
  ];
  return parts.filter((p) => p.width > 0 && p.height > 0);
}

/** What two rectangles share, or null. */
export function intersectRects(a: Rect, b: Rect): Rect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : null;
}

/** The parts two of the rectangles share, one for every pair that does. */
export function getOverlapRects(rects: readonly Rect[]): Rect[] {
  return rects.flatMap((a, i) => rects.slice(0, i).flatMap((b) => intersectRects(a, b) ?? []));
}

/** What the second line of a slice label says, the longest first; a narrow slice takes a shorter one. */
export function getSliceDetails({ slice, rect }: PlacedSlice): string[] {
  if (slice.rotation !== 0) return [`rotated ${slice.rotation} clockwise`];
  const at = `at ${rect.x}, ${rect.y}`;
  return [`${rect.width} x ${rect.height} ${at}`, at];
}

/** The topmost slice under a point given in output pixels. */
export function getSliceAt(
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  point: { x: number; y: number },
): PlacedSlice | null {
  const placed = getPlacedSlices(output, patterns);
  return (
    placed.findLast(
      ({ rect }) =>
        point.x >= rect.x && point.x < rect.x + rect.width && point.y >= rect.y && point.y < rect.y + rect.height,
    ) ?? null
  );
}
