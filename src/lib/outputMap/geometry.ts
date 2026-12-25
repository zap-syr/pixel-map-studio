// Geometry of slices: source and destination rectangles, rotation and labels (pure).
import type { Rect, Size } from '../../types/canvas';
import type { MediaOutput, OutputSlice, PanelSpan, SliceRotation } from '../../types/outputMap';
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
