// Automatic routing, shared by data and power: only the test whether a chain still fits differs. Pure.
import type { PanelKey, RouteSettings } from '../../types/cabling';
import {
  EMPTY_EXTENT, addToExtent, getExtent, getGridKeys, getPresentMask, mergeExtents, toCell, type Extent, type ScreenGrid,
} from './grid';

/** Whether one chain may hold panels of this count and rectangle. A path is cut where it first fails. */
export type Fits = (extent: Extent) => boolean;

/**
 * The present panels as columns (or rows), ordered from the start corner, each line running away from the
 * start side. Lines without a present panel are left out.
 */
export function getRouteLines(grid: ScreenGrid, settings: Pick<RouteSettings, 'direction' | 'corner'>): PanelKey[][] {
  const keys = getGridKeys(grid.cols, grid.rows);
  const mask = getPresentMask(grid);
  const fromBottom = settings.corner.startsWith('bottom');
  const fromRight = settings.corner.endsWith('right');
  const columns = settings.direction === 'columns';
  const [lineCount, length] = columns ? [grid.cols, grid.rows] : [grid.rows, grid.cols];
  const linesReversed = columns ? fromRight : fromBottom;
  const panelsReversed = columns ? fromBottom : fromRight;
  const lines: PanelKey[][] = [];
  for (let l = 0; l < lineCount; l++) {
    const at = linesReversed ? lineCount - 1 - l : l;
    const line: PanelKey[] = [];
    for (let p = 0; p < length; p++) {
      const step = panelsReversed ? length - 1 - p : p;
      const index = columns ? step * grid.cols + at : at * grid.cols + step;
      if (mask[index] === 1) line.push(keys[index]!);
    }
    if (line.length > 0) lines.push(line);
  }
  return lines;
}

/** Every second line runs back in a snake. */
function joinLines(lines: readonly PanelKey[][], settings: Pick<RouteSettings, 'pattern'>): PanelKey[] {
  return lines.flatMap((line, i) => (settings.pattern === 'snake' && i % 2 === 1 ? [...line].reverse() : line));
}

/** A line runs one way, so its two ends span it. */
function getLineExtent(line: readonly PanelKey[]): Extent {
  return { ...getExtent([line[0]!, line.at(-1)!]), count: line.length };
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
 * Chains over all present panels, in the order they are numbered. A chain of whole lines begins on the start
 * side. Pieces of a line that is longer than a chain, and filled ports (`keepWhole` off), may begin anywhere.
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
    const alone = getLineExtent(line);
    const merged = mergeExtents(extent, alone);
    if (fits(merged)) {
      group.push(line);
      extent = merged;
      continue;
    }
    flush();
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
