// Automatic routing, shared by data and power: only the test whether a chain still fits differs. Pure.
import type { PanelKey, RouteSettings } from '../../types/cabling';
import { panelKey } from '../panels';
import { EMPTY_EXTENT, addToExtent, toCell, type Extent, type ScreenGrid } from './grid';

/** Whether one chain may hold panels of this count and rectangle. Must not turn true again by adding panels. */
export type Fits = (extent: Extent) => boolean;

/**
 * The present panels as columns (or rows), ordered from the start corner, each line running away from the
 * start side. Lines without a present panel are left out.
 */
export function getRouteLines(grid: ScreenGrid, settings: Pick<RouteSettings, 'direction' | 'corner'>): PanelKey[][] {
  const removed = new Set(grid.removedPanels);
  const fromBottom = settings.corner.startsWith('bottom');
  const fromRight = settings.corner.endsWith('right');
  const range = (count: number, reversed: boolean) =>
    Array.from({ length: count }, (_, i) => (reversed ? count - i : i + 1));
  const rows = range(grid.rows, fromBottom);
  const cols = range(grid.cols, fromRight);
  const lines =
    settings.direction === 'columns'
      ? cols.map((col) => rows.map((row) => panelKey(row, col)))
      : rows.map((row) => cols.map((col) => panelKey(row, col)));
  return lines.map((line) => line.filter((key) => !removed.has(key))).filter((line) => line.length > 0);
}

/** Every second line runs back in a snake. */
function joinLines(lines: readonly PanelKey[][], settings: Pick<RouteSettings, 'pattern'>): PanelKey[] {
  return lines.flatMap((line, i) => (settings.pattern === 'snake' && i % 2 === 1 ? [...line].reverse() : line));
}

function addAll(extent: Extent, line: readonly PanelKey[]): Extent {
  return line.reduce((sum, key) => addToExtent(sum, toCell(key)), extent);
}

/** Cuts a path into pieces as long as they fit. */
function cutPath(path: readonly PanelKey[], fits: Fits): PanelKey[][] {
  const pieces: PanelKey[][] = [];
  let piece: PanelKey[] = [];
  let extent = EMPTY_EXTENT;
  for (const key of path) {
    const cell = toCell(key);
    const next = addToExtent(extent, cell);
    if (piece.length > 0 && !fits(next)) {
      pieces.push(piece);
      piece = [key];
      extent = addToExtent(EMPTY_EXTENT, cell);
    } else {
      piece.push(key);
      extent = next;
    }
  }
  if (piece.length > 0) pieces.push(piece);
  return pieces;
}

/**
 * Chains over all present panels, in the order they are numbered. Every chain begins on the start side.
 * Null when not even one panel fits a chain.
 */
export function autoRoute(grid: ScreenGrid, settings: RouteSettings, fits: Fits): PanelKey[][] | null {
  const lines = getRouteLines(grid, settings);
  if (lines.length === 0) return [];
  if (!fits({ count: 1, minRow: 1, maxRow: 1, minCol: 1, maxCol: 1 })) return null;
  // Filled ports run on through all lines, so a chain may begin in the middle of one
  if (!settings.keepWhole) return cutPath(joinLines(lines, settings), fits);

  const chains: PanelKey[][] = [];
  let group: PanelKey[][] = [];
  let extent = EMPTY_EXTENT;
  const flush = () => {
    if (group.length > 0) chains.push(joinLines(group, settings));
    group = [];
    extent = EMPTY_EXTENT;
  };
  for (const line of lines) {
    const merged = addAll(extent, line);
    if (fits(merged)) {
      group.push(line);
      extent = merged;
      continue;
    }
    flush();
    const alone = addAll(EMPTY_EXTENT, line);
    if (fits(alone)) {
      group = [line];
      extent = alone;
    } else {
      // A line longer than a chain is split, and its pieces share a chain with no other line
      chains.push(...cutPath(line, fits));
    }
  }
  flush();
  return chains;
}
