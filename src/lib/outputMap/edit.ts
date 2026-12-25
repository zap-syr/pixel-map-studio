// Changes of single slices: move, rotate, remove, split (pure; a map that does not change is returned as is).
import type { MediaOutput, OutputMap, OutputSlice, PanelSpan } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { MAX_POSITION_PX } from '../canvasCalc';
import type { IdFactory } from '../fileFields';
import { randomId } from '../id';
import { getPlacedSlice, getSpanRect, rotateClockwise, rotateSubRect, type PlacedSlice } from './geometry';

export const NUDGE_PX = 1;
export const NUDGE_BIG_PX = 10;

export function clampPosition(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(MAX_POSITION_PX, Math.max(-MAX_POSITION_PX, Math.round(value)));
}

export function findSlice(map: OutputMap, sliceId: string): { output: MediaOutput; slice: OutputSlice } | null {
  for (const output of map.outputs) {
    const slice = output.slices.find((s) => s.id === sliceId);
    if (slice) return { output, slice };
  }
  return null;
}

/** Replaces slices by what `change` returns: none, one or several. Untouched outputs keep their identity. */
function changeSlices(map: OutputMap, change: (slice: OutputSlice) => OutputSlice | OutputSlice[]): OutputMap {
  let changed = false;
  const outputs = map.outputs.map((output) => {
    let touched = false;
    const slices = output.slices.flatMap((slice) => {
      const next = change(slice);
      if (next !== slice) touched = true;
      return next;
    });
    if (!touched) return output;
    changed = true;
    return { ...output, slices };
  });
  return changed ? { ...map, outputs } : map;
}

export function setSlicePosition(map: OutputMap, sliceId: string, x: number, y: number): OutputMap {
  const next = { x: clampPosition(x), y: clampPosition(y) };
  return changeSlices(map, (s) => (s.id !== sliceId || (s.x === next.x && s.y === next.y) ? s : { ...s, ...next }));
}

export function nudgeSlice(map: OutputMap, sliceId: string, dx: number, dy: number): OutputMap {
  const found = findSlice(map, sliceId);
  return found ? setSlicePosition(map, sliceId, found.slice.x + dx, found.slice.y + dy) : map;
}

/** Places a slice at a position of an output; coming from another output it lands on top. */
export function moveSlice(map: OutputMap, sliceId: string, outputId: string, x: number, y: number): OutputMap {
  const found = findSlice(map, sliceId);
  if (!found || !map.outputs.some((o) => o.id === outputId)) return map;
  if (found.output.id === outputId) return setSlicePosition(map, sliceId, x, y);
  const moved = { ...found.slice, x: clampPosition(x), y: clampPosition(y) };
  const outputs = map.outputs.map((output) => {
    if (output.id === found.output.id) return { ...output, slices: output.slices.filter((s) => s.id !== sliceId) };
    if (output.id === outputId) return { ...output, slices: [...output.slices, moved] };
    return output;
  });
  return { ...map, outputs };
}

/** Turns a slice by 90 degrees clockwise; its top-left corner stays. */
export function rotateSlice(map: OutputMap, sliceId: string): OutputMap {
  return changeSlices(map, (s) => (s.id === sliceId ? { ...s, rotation: rotateClockwise(s.rotation) } : s));
}

export function removeSlice(map: OutputMap, sliceId: string): OutputMap {
  return changeSlices(map, (s) => (s.id === sliceId ? [] : s));
}

/** Takes screens off the map: the cross of the screens list, and the deletion of screens. */
export function removeScreenSlices(map: OutputMap, patternIds: ReadonlySet<string>): OutputMap {
  return changeSlices(map, (s) => (patternIds.has(s.patternId) ? [] : s));
}

/**
 * Takes the current grid of a screen as the one its slices were made for: they are cut down to it, and those
 * with nothing left are removed. Only on the user's request.
 */
export function acceptGrid(map: OutputMap, pattern: PatternConfig): OutputMap {
  const grid = { cols: pattern.cols, rows: pattern.rows };
  return changeSlices(map, (slice) => {
    if (slice.patternId !== pattern.id || (slice.grid.cols === grid.cols && slice.grid.rows === grid.rows)) {
      return slice;
    }
    const placed = getPlacedSlice(slice, pattern);
    return placed ? { ...slice, ...placed.span, grid } : [];
  });
}

export type SplitAxis = 'column' | 'row';

export interface Split {
  axis: SplitAxis;
  /** The last column or row of the screen that stays in the first part. */
  after: number;
}

/** The values `after` can take; null when the slice is only one panel wide along the axis. */
export function getSplitRange(span: PanelSpan, axis: SplitAxis): { min: number; max: number } | null {
  const first = axis === 'column' ? span.col : span.row;
  const count = axis === 'column' ? span.cols : span.rows;
  return count > 1 ? { min: first, max: first + count - 2 } : null;
}

/**
 * The split offered at first: along the side that leaves the output (else the one that can be cut), after the
 * last panel that still fits from where the slice stands. Falls back to halves.
 */
export function getDefaultSplit(output: MediaOutput, placed: PlacedSlice, axis?: SplitAxis): Split | null {
  const { pattern, span, slice, rect } = placed;
  const turned = slice.rotation === 90 || slice.rotation === 270;
  const overflowsX = rect.x + rect.width > output.width;
  const overflowsY = rect.y + rect.height > output.height;
  const overflowsColumns = turned ? overflowsY : overflowsX;
  const overflowsRows = turned ? overflowsX : overflowsY;

  let chosen: SplitAxis = axis ?? (!overflowsColumns && overflowsRows ? 'row' : 'column');
  if (!axis && !getSplitRange(span, chosen)) chosen = chosen === 'column' ? 'row' : 'column';
  const range = getSplitRange(span, chosen);
  if (!range) return null;

  const alongX = (chosen === 'column') !== turned;
  const side = alongX ? output.width : output.height;
  const position = alongX ? slice.x : slice.y;
  const panel = chosen === 'column' ? pattern.panelResX : pattern.panelResY;
  const count = chosen === 'column' ? span.cols : span.rows;

  let fit = Math.floor((side - Math.max(0, position)) / panel);
  if (fit < 1 || fit >= count) fit = Math.floor(side / panel);
  if (fit < 1 || fit >= count) fit = Math.ceil(count / 2);
  return { axis: chosen, after: range.min + fit - 1 };
}

/**
 * Cuts a slice in two between columns or rows. Both parts stay where their pixels were in the output; the
 * first keeps the id. Null when the cut is not inside the slice.
 */
export function splitSlice(
  map: OutputMap,
  sliceId: string,
  split: Split,
  patterns: readonly PatternConfig[],
  newId: IdFactory = randomId,
): { map: OutputMap; sliceIds: [string, string] } | null {
  const found = findSlice(map, sliceId);
  const pattern = found && patterns.find((p) => p.id === found.slice.patternId);
  const placed = found && pattern && getPlacedSlice(found.slice, pattern);
  if (!placed) return null;
  const { slice, span, source } = placed;
  const range = getSplitRange(span, split.axis);
  if (!range || !Number.isInteger(split.after) || split.after < range.min || split.after > range.max) return null;

  const spans: [PanelSpan, PanelSpan] =
    split.axis === 'column'
      ? [
          { ...span, cols: split.after - span.col + 1 },
          { ...span, col: split.after + 1, cols: span.col + span.cols - 1 - split.after },
        ]
      : [
          { ...span, rows: split.after - span.row + 1 },
          { ...span, row: split.after + 1, rows: span.row + span.rows - 1 - split.after },
        ];
  const ids: [string, string] = [slice.id, newId()];
  const parts = spans.map((part, index): OutputSlice => {
    const rect = getSpanRect(part, placed.pattern);
    const local = { ...rect, x: rect.x - source.x, y: rect.y - source.y };
    const at = rotateSubRect(local, source, slice.rotation);
    return { ...slice, ...part, id: ids[index]!, x: clampPosition(slice.x + at.x), y: clampPosition(slice.y + at.y) };
  });
  return { map: changeSlices(map, (s) => (s.id === sliceId ? parts : s)), sliceIds: ids };
}
