// Putting screens into outputs: "Add", a drop from the screens list and "Auto place" (pure, deterministic).
import type { Rect, Size } from '../../types/canvas';
import type { MediaOutput, OutputMap, OutputSlice, PanelSpan } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { getTotalResolution } from '../calc';
import type { IdFactory } from '../fileFields';
import { randomId } from '../id';
import { countPanels, getCoverage, getMaskBounds, getScreenSlices, selectPanels, type Coverage } from './coverage';
import { getPlacedSlices, getSpanRect } from './geometry';
import { clampPosition } from './edit';

/** A cut into more pieces than this is not tried: no map holds that many. */
const MAX_PIECES = 10_000;

/**
 * The first free place for a `width` x `height` rectangle inside the output: topmost, then leftmost. Blockers
 * must be sorted by x.
 */
export function findFreePlace(
  output: Size,
  blockers: readonly Rect[],
  width: number,
  height: number,
): { x: number; y: number } | null {
  if (width > output.width || height > output.height) return null;
  // A free place can always be pushed up to the top or to the bottom edge of a blocker
  const tops = [...new Set([0, ...blockers.map((r) => r.y + r.height)])]
    .filter((y) => y >= 0 && y + height <= output.height)
    .sort((a, b) => a - b);
  for (const y of tops) {
    let x = 0;
    for (const r of blockers) {
      if (r.y >= y + height || r.y + r.height <= y) continue;
      if (r.x >= x + width) break;
      x = Math.max(x, r.x + r.width);
    }
    if (x + width <= output.width) return { x, y };
  }
  return null;
}

/** What already stands in the outputs, plus the sizes known to fit nowhere any more. */
interface Room {
  output: MediaOutput;
  blockers: Rect[];
  failed: Size[];
}

function getRooms(map: OutputMap, patterns: readonly PatternConfig[]): Room[] {
  return map.outputs.map((output) => ({
    output,
    blockers: getPlacedSlices(output, patterns)
      .map((p) => p.rect)
      .sort((a, b) => a.x - b.x),
    failed: [],
  }));
}

const copyRooms = (rooms: readonly Room[]): Room[] =>
  rooms.map((room) => ({ output: room.output, blockers: [...room.blockers], failed: [...room.failed] }));

/** Takes the first free place of the first output that has one. */
function takePlace(rooms: readonly Room[], { width, height }: Size): { outputId: string; x: number; y: number } | null {
  for (const room of rooms) {
    // Blockers are only added, so what did not fit before (or anything larger) does not fit now
    if (room.failed.some((f) => width >= f.width && height >= f.height)) continue;
    const at = findFreePlace(room.output, room.blockers, width, height);
    if (!at) {
      room.failed.push({ width, height });
      continue;
    }
    let index = room.blockers.findIndex((r) => r.x > at.x);
    if (index < 0) index = room.blockers.length;
    room.blockers.splice(index, 0, { ...at, width, height });
    return { outputId: room.output.id, ...at };
  }
  return null;
}

/**
 * The blocks of panels still to place: the whole grid for a screen with no slice on it (holes stay inside),
 * else rectangles without any panel that is already in a slice.
 */
export function getUnplacedSpans(coverage: Coverage): PanelSpan[] {
  const { cols, rows, counts } = coverage;
  const needed = selectPanels(coverage, (count) => count === 0);
  const bounds = getMaskBounds(needed, cols);
  if (!bounds) return [];
  if (counts.every((count) => count === 0)) return [{ col: 1, row: 1, cols, rows }];

  const taken = counts.map((count) => (count > 0 ? 1 : 0));
  const isFree = (col: number, row: number, width: number) => {
    for (let c = col; c < col + width; c++) if (taken[row * cols + c]) return false;
    return true;
  };
  let clear = true;
  for (let row = bounds.row - 1; row < bounds.row - 1 + bounds.rows; row++) {
    if (!isFree(bounds.col - 1, row, bounds.cols)) clear = false;
  }
  if (clear) return [bounds];

  const spans: PanelSpan[] = [];
  for (let i = 0; i < needed.length; i++) {
    if (!needed[i] || taken[i]) continue;
    const col = i % cols;
    const row = (i - col) / cols;
    let width = 1;
    while (col + width < cols && !taken[i + width]) width++;
    let height = 1;
    while (row + height < rows && isFree(col, row + height, width)) height++;
    for (let r = row; r < row + height; r++) taken.fill(1, r * cols + col, r * cols + col + width);
    spans.push({ col: col + 1, row: row + 1, cols: width, rows: height });
  }
  return spans;
}

function createSlice(
  pattern: PatternConfig,
  span: PanelSpan,
  at: { x: number; y: number },
  newId: IdFactory,
): OutputSlice {
  return {
    id: newId(),
    patternId: pattern.id,
    ...span,
    x: clampPosition(at.x),
    y: clampPosition(at.y),
    rotation: 0,
    grid: { cols: pattern.cols, rows: pattern.rows },
  };
}

function appendSlices(map: OutputMap, added: ReadonlyMap<string, readonly OutputSlice[]>): OutputMap {
  if (added.size === 0) return map;
  return {
    ...map,
    outputs: map.outputs.map((output) => {
      const slices = added.get(output.id);
      return slices ? { ...output, slices: [...output.slices, ...slices] } : output;
    }),
  };
}

export interface AddResult {
  map: OutputMap;
  /** The new slices; empty when nothing was added. */
  sliceIds: string[];
}

const addTo = (added: Map<string, OutputSlice[]>, outputId: string, slice: OutputSlice) => {
  const list = added.get(outputId);
  if (list) list.push(slice);
  else added.set(outputId, [slice]);
};

/**
 * "Add": the whole screen, or what is left of a partly placed one, into the first free place. Without one it
 * goes to the top-left of the first empty output (else of the first), where the checks show what is wrong.
 */
export function addScreen(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  patternId: string,
  newId: IdFactory = randomId,
): AddResult {
  const pattern = patterns.find((p) => p.id === patternId);
  const fallback = map.outputs.find((o) => o.slices.length === 0) ?? map.outputs[0];
  if (!pattern || !fallback) return { map, sliceIds: [] };
  const rooms = getRooms(map, patterns);
  const added = new Map<string, OutputSlice[]>();
  const sliceIds: string[] = [];
  for (const span of getUnplacedSpans(getCoverage(pattern, getScreenSlices(map, patternId)))) {
    const place = takePlace(rooms, getSpanRect(span, pattern)) ?? { outputId: fallback.id, x: 0, y: 0 };
    const slice = createSlice(pattern, span, place, newId);
    addTo(added, place.outputId, slice);
    sliceIds.push(slice.id);
  }
  return { map: appendSlices(map, added), sliceIds };
}

/**
 * A screen dragged from the list: what is not placed yet lands at the point of the output, several parts in
 * their positions relative to each other.
 */
export function placeScreenAt(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  patternId: string,
  outputId: string,
  point: { x: number; y: number },
  newId: IdFactory = randomId,
): AddResult {
  const pattern = patterns.find((p) => p.id === patternId);
  if (!pattern || !map.outputs.some((o) => o.id === outputId)) return { map, sliceIds: [] };
  const spans = getUnplacedSpans(getCoverage(pattern, getScreenSlices(map, patternId)));
  const [first] = spans;
  if (!first) return { map, sliceIds: [] };
  const origin = getSpanRect(first, pattern);
  const slices = spans.map((span) => {
    const rect = getSpanRect(span, pattern);
    return createSlice(pattern, span, { x: point.x + rect.x - origin.x, y: point.y + rect.y - origin.y }, newId);
  });
  return { map: appendSlices(map, new Map([[outputId, slices]])), sliceIds: slices.map((s) => s.id) };
}

/**
 * The ways to cut a block into pieces of whole panels, each as large as one output size holds (the last column
 * and row of pieces take the rest), fewest pieces first. Pieces that are only holes are left out.
 */
function getCuts(
  pattern: PatternConfig,
  span: PanelSpan,
  outputs: readonly MediaOutput[],
  needed: Uint8Array,
): PanelSpan[][] {
  const cuts: PanelSpan[][] = [];
  const seen = new Set<string>();
  for (const output of outputs) {
    const cols = Math.min(span.cols, Math.floor(output.width / pattern.panelResX));
    const rows = Math.min(span.rows, Math.floor(output.height / pattern.panelResY));
    const key = `${cols},${rows}`;
    if (cols < 1 || rows < 1 || seen.has(key)) continue;
    seen.add(key);
    if (Math.ceil(span.cols / cols) * Math.ceil(span.rows / rows) > MAX_PIECES) continue;
    const pieces: PanelSpan[] = [];
    for (let row = span.row; row < span.row + span.rows; row += rows) {
      for (let col = span.col; col < span.col + span.cols; col += cols) {
        const piece = {
          col,
          row,
          cols: Math.min(cols, span.col + span.cols - col),
          rows: Math.min(rows, span.row + span.rows - row),
        };
        if (countNeeded(needed, pattern.cols, piece) > 0) pieces.push(piece);
      }
    }
    cuts.push(pieces);
  }
  return cuts.sort((a, b) => a.length - b.length);
}

function countNeeded(needed: Uint8Array, cols: number, span: PanelSpan): number {
  let count = 0;
  for (let row = span.row - 1; row < span.row - 1 + span.rows; row++) {
    count += countPanels(needed.subarray(row * cols + span.col - 1, row * cols + span.col - 1 + span.cols));
  }
  return count;
}

interface Attempt {
  rooms: Room[];
  placed: Array<{ span: PanelSpan; outputId: string; x: number; y: number }>;
  missedPanels: number;
}

/**
 * Places the pieces on a copy of the rooms. Pieces of a cut screen go into the smallest outputs that hold them,
 * so the larger ones stay for screens that cannot be cut.
 */
function tryPieces(
  rooms: readonly Room[],
  pattern: PatternConfig,
  pieces: readonly PanelSpan[],
  needed: Uint8Array,
  smallestFirst: boolean,
): Attempt {
  const attempt: Attempt = { rooms: copyRooms(rooms), placed: [], missedPanels: 0 };
  // Stable: outputs of one size keep the order of the list
  const order = smallestFirst
    ? attempt.rooms.toSorted((a, b) => a.output.width * a.output.height - b.output.width * b.output.height)
    : attempt.rooms;
  for (const span of pieces) {
    const place = takePlace(order, getSpanRect(span, pattern));
    if (place) attempt.placed.push({ span, ...place });
    else attempt.missedPanels += countNeeded(needed, pattern.cols, span);
  }
  return attempt;
}

const holds = (output: Size, { width, height }: Size) => width <= output.width && height <= output.height;

/** A screen that no output holds whole: only such a screen is ever cut, and so is every rest of it. */
function mustCut(pattern: PatternConfig, outputs: readonly MediaOutput[]): boolean {
  return !outputs.some((o) => holds(o, getTotalResolution(pattern)));
}

/**
 * One round over what is not placed: every block takes the cut that places the most of it. Screens go largest
 * first, with `wholeFirst` those that are not cut before the others.
 */
function placeRound(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  wholeFirst: boolean,
  newId: IdFactory,
): AddResult {
  const jobs = patterns
    .map((pattern) => {
      const coverage = getCoverage(pattern, getScreenSlices(map, pattern.id));
      const needed = selectPanels(coverage, (count) => count === 0);
      const area = countPanels(needed) * pattern.panelResX * pattern.panelResY;
      return { pattern, needed, area, cut: mustCut(pattern, map.outputs), spans: getUnplacedSpans(coverage) };
    })
    .filter((job) => job.area > 0)
    // Stable, so screens of one size keep the order of the list
    .sort((a, b) => (wholeFirst ? Number(a.cut) - Number(b.cut) : 0) || b.area - a.area);

  let rooms = getRooms(map, patterns);
  const added = new Map<string, OutputSlice[]>();
  const sliceIds: string[] = [];

  for (const { pattern, needed, cut, spans } of jobs) {
    for (const span of spans) {
      const cuts = cut ? getCuts(pattern, span, map.outputs, needed) : [[span]];
      let best: Attempt | null = null;
      for (const pieces of cuts) {
        const attempt = tryPieces(rooms, pattern, pieces, needed, cut);
        if (!best || attempt.missedPanels < best.missedPanels) best = attempt;
        if (best.missedPanels === 0) break;
      }
      if (!best) continue;
      rooms = best.rooms;
      for (const { span: piece, outputId, x, y } of best.placed) {
        const slice = createSlice(pattern, piece, { x, y }, newId);
        addTo(added, outputId, slice);
        sliceIds.push(slice.id);
      }
    }
  }
  return { map: appendSlices(map, added), sliceIds };
}

/** Rounds until one adds nothing, so that running again changes nothing: what is left is cut anew each time. */
function placeAll(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  wholeFirst: boolean,
  newId: IdFactory,
): AddResult {
  let current = map;
  const sliceIds: string[] = [];
  for (;;) {
    const round = placeRound(current, patterns, wholeFirst, newId);
    if (round.sliceIds.length === 0) return { map: current, sliceIds };
    current = round.map;
    sliceIds.push(...round.sliceIds);
  }
}

export type UnplacedReason = 'no-outputs' | 'no-room' | 'panel-too-large';

export interface UnplacedScreen {
  patternId: string;
  /** Existing panels that found no place. */
  panels: number;
  reason: UnplacedReason;
}

export interface AutoPlaceResult extends AddResult {
  unplaced: UnplacedScreen[];
}

/** The screens with panels in no slice, in the order of the list, and why. */
function getUnplaced(map: OutputMap, patterns: readonly PatternConfig[]): UnplacedScreen[] {
  return patterns.flatMap((pattern) => {
    const coverage = getCoverage(pattern, getScreenSlices(map, pattern.id));
    const panels = countPanels(selectPanels(coverage, (count) => count === 0));
    if (panels === 0) return [];
    const panel = { width: pattern.panelResX, height: pattern.panelResY };
    let reason: UnplacedReason = 'no-room';
    if (map.outputs.length === 0) reason = 'no-outputs';
    else if (!map.outputs.some((o) => holds(o, panel))) reason = 'panel-too-large';
    return [{ patternId: pattern.id, panels, reason }];
  });
}

/**
 * Places what is not placed yet, without rotation, largest first. A screen that fits no output is cut into
 * slices of whole columns or rows: the fewest that all find room, else as much as possible. When something is
 * left over, the screens that stay whole are tried first; that order is taken if it places everything.
 * Existing slices are never moved or removed.
 */
export function autoPlace(
  map: OutputMap,
  patterns: readonly PatternConfig[],
  newId: IdFactory = randomId,
): AutoPlaceResult {
  const result = placeAll(map, patterns, false, newId);
  const unplaced = getUnplaced(result.map, patterns);
  if (unplaced.length > 0 && patterns.some((p) => mustCut(p, map.outputs))) {
    const other = placeAll(map, patterns, true, newId);
    if (getUnplaced(other.map, patterns).length === 0) return { ...other, unplaced: [] };
  }
  return { ...result, unplaced };
}
