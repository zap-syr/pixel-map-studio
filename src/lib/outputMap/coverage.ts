// Which panels of a screen are in slices of a map (pure).
import type { OutputMap, OutputSlice, PanelSpan } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { getSliceSpan } from './geometry';

/** Panels of one screen; arrays are row by row, index `row * cols + col` (0-based). */
export interface Coverage {
  cols: number;
  rows: number;
  /** 1 for a panel that is not removed. */
  existing: Uint8Array;
  /** Number of slices with the panel. */
  counts: Uint16Array;
}

export function getScreenSlices(map: OutputMap, patternId: string): OutputSlice[] {
  return map.outputs.flatMap((o) => o.slices.filter((s) => s.patternId === patternId));
}

export function getCoverage(pattern: PatternConfig, slices: readonly OutputSlice[]): Coverage {
  const { cols, rows } = pattern;
  const existing = new Uint8Array(cols * rows).fill(1);
  const counts = new Uint16Array(cols * rows);
  // From the removed keys, not by building a key per panel: a grid can have a million
  for (const key of pattern.removedPanels) {
    const [row = 0, col = 0] = key.split(',').map(Number);
    if (row >= 1 && col >= 1 && row <= rows && col <= cols) existing[(row - 1) * cols + col - 1] = 0;
  }
  for (const slice of slices) {
    const span = getSliceSpan(slice, pattern);
    if (!span) continue;
    for (let row = span.row - 1; row < span.row - 1 + span.rows; row++) {
      for (let col = span.col - 1; col < span.col - 1 + span.cols; col++) counts[row * cols + col]!++;
    }
  }
  return { cols, rows, existing, counts };
}

/** 1 for every existing panel whose number of slices passes `test`. */
export function selectPanels(coverage: Coverage, test: (count: number) => boolean): Uint8Array {
  return coverage.existing.map((exists, i) => (exists && test(coverage.counts[i]!) ? 1 : 0));
}

export function countPanels(mask: Uint8Array): number {
  return mask.reduce((sum, value) => sum + value, 0);
}

/** Bounding block of the marked panels; null when none is marked. */
export function getMaskBounds(mask: Uint8Array, cols: number): PanelSpan | null {
  let minCol = Infinity;
  let minRow = Infinity;
  let maxCol = -1;
  let maxRow = -1;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const col = i % cols;
    const row = (i - col) / cols;
    minCol = Math.min(minCol, col);
    maxCol = Math.max(maxCol, col);
    minRow = Math.min(minRow, row);
    maxRow = Math.max(maxRow, row);
  }
  if (maxCol < 0) return null;
  return { col: minCol + 1, row: minRow + 1, cols: maxCol - minCol + 1, rows: maxRow - minRow + 1 };
}
