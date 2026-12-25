// Checks of an output map and the state of every screen (pure). Checks report, they never change the map.
import type { OutputMap, OutputSlice } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { formatCount, joinList } from '../names';
import { countPanels, getCoverage, getMaskBounds, getScreenSlices, selectPanels, type Coverage } from './coverage';
import {
  formatLines,
  formatSpan,
  getPlacedSlices,
  getScreenLabel,
  getSliceLabel,
  isGridChanged,
  type PlacedSlice,
} from './geometry';

export type CheckLevel = 'error' | 'warning' | 'note';

export type CheckKind = 'outside' | 'overlap' | 'uncovered' | 'grid-changed' | 'duplicate' | 'not-placed';

export interface OutputCheck {
  /** Stable key for lists. */
  id: string;
  level: CheckLevel;
  kind: CheckKind;
  text: string;
  patternId: string;
  /** Set for checks of one output. */
  outputId?: string;
  /** Slices a click on the check can select; the first is the one the text is about. */
  sliceIds: string[];
}

export type ScreenState = 'placed' | 'partly' | 'not-placed' | 'check';

export interface MapAnalysis {
  /** Errors, then warnings, then notes. */
  checks: OutputCheck[];
  counts: Record<CheckLevel, number>;
  /** State of every screen of the project, by pattern id. */
  screens: Map<string, ScreenState>;
}

/** Ranges of the whole columns or rows that make up the marked panels; null when they cut through lines. */
function wholeLines(
  mask: Uint8Array,
  existing: Uint8Array,
  lines: number,
  length: number,
  index: (line: number, at: number) => number,
): Array<[number, number]> | null {
  const ranges: Array<[number, number]> = [];
  for (let line = 0; line < lines; line++) {
    let marked = false;
    let missed = false;
    for (let at = 0; at < length; at++) {
      const i = index(line, at);
      if (mask[i]) marked = true;
      else if (existing[i]) missed = true;
    }
    if (!marked) continue;
    if (missed) return null;
    const last = ranges.at(-1);
    if (last && last[1] === line) last[1] = line + 1;
    else ranges.push([line + 1, line + 1]);
  }
  return ranges;
}

/**
 * The marked panels in words: whole columns, whole rows, or one block. `singular` tells the verb; null when
 * they are scattered.
 */
function describePanels(mask: Uint8Array, coverage: Coverage): { text: string; singular: boolean } | null {
  const { cols, rows, existing } = coverage;
  const columns = wholeLines(mask, existing, cols, rows, (col, row) => row * cols + col);
  const asRows = columns ? null : wholeLines(mask, existing, rows, cols, (row, col) => row * cols + col);
  const ranges = columns ?? asRows;
  if (ranges) {
    const noun = columns ? 'column' : 'row';
    return { text: formatLines(noun, ranges), singular: ranges.length === 1 && ranges[0]![0] === ranges[0]![1] };
  }
  const block = getMaskBounds(mask, cols);
  if (!block) return null;
  for (let row = block.row - 1; row < block.row - 1 + block.rows; row++) {
    for (let col = block.col - 1; col < block.col - 1 + block.cols; col++) {
      if (existing[row * cols + col] && !mask[row * cols + col]) return null;
    }
  }
  return { text: formatSpan(block), singular: block.cols === 1 && block.rows === 1 };
}

function panelText(name: string, mask: Uint8Array, coverage: Coverage, where: string): string {
  const panels = formatCount(countPanels(mask), 'panel');
  const what = describePanels(mask, coverage);
  if (!what) return `${name}: ${panels} ${countPanels(mask) === 1 ? 'is' : 'are'} ${where}`;
  return `${name}: ${what.text} ${what.singular ? 'is' : 'are'} ${where} (${panels})`;
}

/** Errors of one output: slices that leave it and slices that lie on each other. */
function checkOutput(
  outputId: string,
  outputName: string,
  size: { width: number; height: number },
  placed: readonly PlacedSlice[],
): OutputCheck[] {
  const checks: OutputCheck[] = [];
  for (const [i, current] of placed.entries()) {
    const { rect, pattern, slice } = current;
    const over = Math.max(-rect.x, -rect.y, rect.x + rect.width - size.width, rect.y + rect.height - size.height);
    if (over > 0) {
      checks.push({
        id: `outside:${slice.id}`,
        level: 'error',
        kind: 'outside',
        text: `${outputName}: ${getScreenLabel(pattern)} is ${over} px outside the output`,
        patternId: pattern.id,
        outputId,
        sliceIds: [slice.id],
      });
    }
    for (const earlier of placed.slice(0, i)) {
      const width =
        Math.min(rect.x + rect.width, earlier.rect.x + earlier.rect.width) - Math.max(rect.x, earlier.rect.x);
      const height =
        Math.min(rect.y + rect.height, earlier.rect.y + earlier.rect.height) - Math.max(rect.y, earlier.rect.y);
      if (width <= 0 || height <= 0) continue;
      // Two slices of one screen need their columns and rows to be told apart
      const same = earlier.pattern.id === pattern.id;
      const name = (p: PlacedSlice) => (same ? getSliceLabel(p.span, p.pattern) : getScreenLabel(p.pattern));
      checks.push({
        id: `overlap:${slice.id}:${earlier.slice.id}`,
        level: 'error',
        kind: 'overlap',
        text: `${outputName}: ${name(current)} overlaps ${name(earlier)} by ${width} x ${height} px`,
        patternId: pattern.id,
        outputId,
        sliceIds: [slice.id, earlier.slice.id],
      });
    }
  }
  return checks;
}

export function analyzeOutputMap(map: OutputMap, patterns: readonly PatternConfig[]): MapAnalysis {
  const errors = map.outputs.flatMap((o) => checkOutput(o.id, o.name, o, getPlacedSlices(o, patterns)));
  const warnings: OutputCheck[] = [];
  const notes: OutputCheck[] = [];
  const screens = new Map<string, ScreenState>();
  // The later slice of an overlapping pair is the one to look at
  const flagged = new Set(errors.map((c) => c.patternId));

  for (const pattern of patterns) {
    const name = getScreenLabel(pattern);
    const slices = getScreenSlices(map, pattern.id);
    const coverage = getCoverage(pattern, slices);
    const common = (kind: CheckKind, level: CheckLevel, text: string, ids: OutputSlice[] = slices): OutputCheck => ({
      id: `${kind}:${pattern.id}`,
      level,
      kind,
      text,
      patternId: pattern.id,
      sliceIds: ids.map((s) => s.id),
    });

    if (slices.length === 0) {
      screens.set(pattern.id, 'not-placed');
      if (coverage.existing.includes(1)) notes.push(common('not-placed', 'note', `${name} is not placed`));
      continue;
    }

    const uncovered = selectPanels(coverage, (count) => count === 0);
    if (uncovered.includes(1)) {
      warnings.push(common('uncovered', 'warning', panelText(name, uncovered, coverage, 'in no slice')));
    }

    const stale = slices.filter((s) => isGridChanged(s, pattern));
    if (stale.length > 0) {
      const before = stale[0]!.grid;
      const text = `${name}: the grid was ${before.cols} x ${before.rows} when it was placed, it is ${pattern.cols} x ${pattern.rows} now`;
      warnings.push(common('grid-changed', 'warning', text, stale));
    }

    const twice = selectPanels(coverage, (count) => count > 1);
    if (twice.includes(1)) {
      // Removed panels do not count, however many slices lie over their holes
      const most = coverage.counts.reduce((max, count, i) => (coverage.existing[i] ? Math.max(max, count) : max), 0);
      const where = `in ${most > 2 ? 'several' : 'two'} slices`;
      notes.push(common('duplicate', 'note', panelText(name, twice, coverage, where)));
    }

    // A screen whose slices all lie beyond its grid must stay removable, so it is not "not placed"
    const covered = coverage.counts.some((count) => count > 0);
    if (uncovered.includes(1) && covered) screens.set(pattern.id, 'partly');
    else screens.set(pattern.id, !covered || stale.length > 0 || flagged.has(pattern.id) ? 'check' : 'placed');
  }

  return {
    checks: [...errors, ...warnings, ...notes],
    counts: { error: errors.length, warning: warnings.length, note: notes.length },
    screens,
  };
}

/** "every panel of MAIN is in one slice" after a split, or null when that is not so. */
export function getCompleteScreensText(map: OutputMap, patterns: readonly PatternConfig[]): string | null {
  const names = patterns
    .filter((pattern) => {
      const slices = getScreenSlices(map, pattern.id);
      if (slices.length < 2) return false;
      const { existing, counts } = getCoverage(pattern, slices);
      return existing.every((exists, i) => !exists || counts[i] === 1);
    })
    .map(getScreenLabel);
  return names.length > 0 ? `every panel of ${joinList(names)} is in one slice` : null;
}
