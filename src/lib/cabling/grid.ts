// Geometry of a screen as cabling sees it: present panels, neighbors, jumpers. Pure.
import type { PanelKey } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { panelKey, parsePanelKey } from '../panels';

export type ScreenGrid = Pick<PatternConfig, 'cols' | 'rows' | 'removedPanels'>;
export type PanelPitch = Pick<PatternConfig, 'physicalWidthMm' | 'physicalHeightMm'>;

export interface Cell {
  row: number;
  col: number;
}

/** Cell 0,0 (outside every grid) for a text that is not a panel key. */
export function toCell(key: PanelKey): Cell {
  return parsePanelKey(key) ?? { row: 0, col: 0 };
}

export function getPresentPanels(grid: ScreenGrid): Set<PanelKey> {
  const removed = new Set(grid.removedPanels);
  const present = new Set<PanelKey>();
  for (let row = 1; row <= grid.rows; row++) {
    for (let col = 1; col <= grid.cols; col++) {
      const key = panelKey(row, col);
      if (!removed.has(key)) present.add(key);
    }
  }
  return present;
}

/** Panels touch by an edge; a diagonal step already needs a longer jumper. */
export function areAdjacent(a: PanelKey, b: PanelKey): boolean {
  const from = toCell(a);
  const to = toCell(b);
  return Math.abs(from.row - to.row) + Math.abs(from.col - to.col) === 1;
}

/** Count and bounding rectangle of a set of panels, built up one panel at a time. */
export interface Extent {
  count: number;
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export const EMPTY_EXTENT: Extent = { count: 0, minRow: Infinity, maxRow: -Infinity, minCol: Infinity, maxCol: -Infinity };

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
  return panels.reduce((extent, key) => addToExtent(extent, toCell(key)), EMPTY_EXTENT);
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

function crossesRemoved(from: Cell, to: Cell, removed: ReadonlySet<PanelKey>): boolean {
  const dr = to.row - from.row;
  const dc = to.col - from.col;
  const reach = (Math.abs(dr) + Math.abs(dc)) / 2;
  for (let row = Math.min(from.row, to.row); row <= Math.max(from.row, to.row); row++) {
    for (let col = Math.min(from.col, to.col); col <= Math.max(from.col, to.col); col++) {
      if (!removed.has(panelKey(row, col))) continue;
      // The segment between the two centers passes through the inside of this cell
      if (Math.abs(dr * (col - from.col) - dc * (row - from.row)) < reach) return true;
    }
  }
  return false;
}

export function findJumpers(panels: readonly PanelKey[], grid: ScreenGrid & PanelPitch): Jumper[] {
  const removed = new Set(grid.removedPanels);
  const jumpers: Jumper[] = [];
  for (let i = 1; i < panels.length; i++) {
    const from = panels[i - 1]!;
    const to = panels[i]!;
    if (areAdjacent(from, to)) continue;
    const a = toCell(from);
    const b = toCell(to);
    jumpers.push({
      from,
      to,
      lengthMm: Math.hypot((b.col - a.col) * grid.physicalWidthMm, (b.row - a.row) * grid.physicalHeightMm),
      crossesGap: crossesRemoved(a, b, removed),
    });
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
