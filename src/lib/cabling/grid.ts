// Geometry of a screen as cabling sees it: present panels, neighbors, jumpers. Pure. A project can hold tens of
// thousands of panels, so panels are looked up by their place in the grid rather than in sets of key texts.
import type { PanelKey } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { panelKey } from '../panels';

export type ScreenGrid = Pick<PatternConfig, 'cols' | 'rows' | 'removedPanels'>;
export type PanelPitch = Pick<PatternConfig, 'physicalWidthMm' | 'physicalHeightMm'>;

export interface Cell {
  row: number;
  col: number;
}

const gridKeys = new Map<string, readonly PanelKey[]>();
// Reading a key as text is the slowest step of a large project, so the cell of every key made here is kept
const cells = new Map<PanelKey, Readonly<Cell>>();

/** Cell 0,0 (outside every grid) for a text that is not a panel key. */
export function toCell(key: PanelKey): Readonly<Cell> {
  const known = cells.get(key);
  if (known) return known;
  const comma = key.indexOf(',');
  const row = +key.slice(0, comma);
  const col = +key.slice(comma + 1);
  return comma > 0 && row > 0 && col > 0 ? { row, col } : { row: 0, col: 0 };
}

/** The keys of a grid row by row, made once per size. */
export function getGridKeys(cols: number, rows: number): readonly PanelKey[] {
  const size = `${cols}x${rows}`;
  let keys = gridKeys.get(size);
  if (!keys) {
    keys = Array.from({ length: cols * rows }, (_, i) => {
      const cell = { row: Math.floor(i / cols) + 1, col: (i % cols) + 1 };
      const key = panelKey(cell.row, cell.col);
      cells.set(key, cell);
      return key;
    });
    // Sizes pile up while a number is being typed
    if (gridKeys.size >= 64) gridKeys.clear();
    gridKeys.set(size, keys);
  }
  return keys;
}

/** Place of a key in `getGridKeys`, -1 for a panel outside the grid. */
export function getPanelIndex(key: PanelKey, grid: Pick<ScreenGrid, 'cols' | 'rows'>): number {
  const { row, col } = toCell(key);
  if (row < 1 || col < 1 || row > grid.rows || col > grid.cols) return -1;
  return (row - 1) * grid.cols + col - 1;
}

/** 1 for every present panel, in the order of `getGridKeys`. */
export function getPresentMask(grid: ScreenGrid): Uint8Array {
  const mask = new Uint8Array(grid.cols * grid.rows).fill(1);
  for (const key of grid.removedPanels) {
    const index = getPanelIndex(key, grid);
    if (index >= 0) mask[index] = 0;
  }
  return mask;
}

export function isPresent(key: PanelKey, grid: ScreenGrid, mask: Uint8Array): boolean {
  const index = getPanelIndex(key, grid);
  return index >= 0 && mask[index] === 1;
}

export function getPresentPanels(grid: ScreenGrid): Set<PanelKey> {
  const mask = getPresentMask(grid);
  return new Set(getGridKeys(grid.cols, grid.rows).filter((_, i) => mask[i] === 1));
}

/** Present panels that none of the chains holds, row by row. */
export function getUnfedPanels(grid: ScreenGrid, chains: readonly { panels: readonly PanelKey[] }[]): PanelKey[] {
  const open = getPresentMask(grid);
  for (const chain of chains) {
    for (const key of chain.panels) {
      const index = getPanelIndex(key, grid);
      if (index >= 0) open[index] = 0;
    }
  }
  const keys = getGridKeys(grid.cols, grid.rows);
  const unfed: PanelKey[] = [];
  for (let i = 0; i < open.length; i++) if (open[i] === 1) unfed.push(keys[i]!);
  return unfed;
}

const touches = (a: Cell, b: Cell) => Math.abs(a.row - b.row) + Math.abs(a.col - b.col) === 1;

/** Panels touch by an edge; a diagonal step already needs a longer jumper. */
export function areAdjacent(a: PanelKey, b: PanelKey): boolean {
  return touches(toCell(a), toCell(b));
}

/** Count and bounding rectangle of a set of panels. */
export interface Extent {
  count: number;
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export const EMPTY_EXTENT: Extent = { count: 0, minRow: Infinity, maxRow: -Infinity, minCol: Infinity, maxCol: -Infinity };

export function mergeExtents(a: Extent, b: Extent): Extent {
  return {
    count: a.count + b.count,
    minRow: Math.min(a.minRow, b.minRow),
    maxRow: Math.max(a.maxRow, b.maxRow),
    minCol: Math.min(a.minCol, b.minCol),
    maxCol: Math.max(a.maxCol, b.maxCol),
  };
}

export function addToExtent(extent: Extent, cell: Cell): Extent {
  return {
    count: extent.count + 1,
    minRow: Math.min(extent.minRow, cell.row),
    maxRow: Math.max(extent.maxRow, cell.row),
    minCol: Math.min(extent.minCol, cell.col),
    maxCol: Math.max(extent.maxCol, cell.col),
  };
}

export function getExtent(panels: readonly PanelKey[]): Extent {
  const extent = { ...EMPTY_EXTENT };
  for (const key of panels) {
    const { row, col } = toCell(key);
    extent.count++;
    if (row < extent.minRow) extent.minRow = row;
    if (row > extent.maxRow) extent.maxRow = row;
    if (col < extent.minCol) extent.minCol = col;
    if (col > extent.maxCol) extent.maxCol = col;
  }
  return extent;
}

/** Panels in the rectangle around the set, empty places included. */
export function getRectanglePanels(extent: Extent): number {
  return extent.count === 0 ? 0 : (extent.maxRow - extent.minRow + 1) * (extent.maxCol - extent.minCol + 1);
}

/** The same panel as seen from behind the screen, for drawing the rear view. Labels keep the front numbers. */
export function mirrorColumn(col: number, cols: number): number {
  return cols + 1 - col;
}

/** A jumper between two panels that do not touch. */
export interface Jumper {
  from: PanelKey;
  to: PanelKey;
  lengthMm: number;     // Between the panel centers, so the cable must be longer
  crossesGap: boolean;  // The straight way goes over a removed panel
}

function crossesRemoved(from: Cell, to: Cell, grid: ScreenGrid, mask: Uint8Array): boolean {
  const dr = to.row - from.row;
  const dc = to.col - from.col;
  const reach = (Math.abs(dr) + Math.abs(dc)) / 2;
  const lastRow = Math.min(grid.rows, Math.max(from.row, to.row));
  const lastCol = Math.min(grid.cols, Math.max(from.col, to.col));
  for (let row = Math.max(1, Math.min(from.row, to.row)); row <= lastRow; row++) {
    for (let col = Math.max(1, Math.min(from.col, to.col)); col <= lastCol; col++) {
      if (mask[(row - 1) * grid.cols + col - 1] === 1) continue;
      // The segment between the two centers passes through the inside of this cell
      if (Math.abs(dr * (col - from.col) - dc * (row - from.row)) < reach) return true;
    }
  }
  return false;
}

export function findJumpers(
  panels: readonly PanelKey[],
  grid: ScreenGrid & PanelPitch,
  mask: Uint8Array = getPresentMask(grid),
): Jumper[] {
  const jumpers: Jumper[] = [];
  let a = toCell(panels[0] ?? '');
  for (let i = 1; i < panels.length; i++) {
    const b = toCell(panels[i]!);
    if (!touches(a, b)) {
      jumpers.push({
        from: panels[i - 1]!,
        to: panels[i]!,
        lengthMm: Math.hypot((b.col - a.col) * grid.physicalWidthMm, (b.row - a.row) * grid.physicalHeightMm),
        crossesGap: crossesRemoved(a, b, grid, mask),
      });
    }
    a = b;
  }
  return jumpers;
}

export interface CableCount {
  jumpers: number; // Panel to panel
  chains: number;  // Each takes one run to a main port (and one to a backup port), or one mains lead
}

export function countCables(chains: readonly { panels: readonly PanelKey[] }[]): CableCount {
  const used = chains.filter((chain) => chain.panels.length > 0);
  return { jumpers: used.reduce((sum, chain) => sum + chain.panels.length - 1, 0), chains: used.length };
}
