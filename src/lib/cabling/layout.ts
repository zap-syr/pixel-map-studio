// Where the panels, chains and labels of one screen are on the stage, in world units: a panel is 56 wide and as
// high as its physical shape. Pure. Panel keys stay those of the front view; the rear view mirrors the columns.
import type { PanelKey } from '../../types/cabling';
import type { Size } from '../../types/canvas';
import { panelKey } from '../panels';
import { clampScale, type ViewTransform } from '../viewZoom';
import { mirrorColumn, toCell, type PanelPitch, type ScreenGrid } from './grid';

export const CELL_WIDTH = 56;
/** A chain runs a little right of the panel centers, clear of the panel labels. */
const CHAIN_SHIFT = 4;
/** From an edge of the grid to the middle of a label outside it, above or below / left or right. */
const OUTSIDE_Y = 19;
const OUTSIDE_X = 27;
/** A label inside its panel sits below the chain point, clear of the end handle, as a share of the panel height. */
const INSIDE = 0.32;

/**
 * Room around the screen on the stage, in pixels: the sides for the labels of the chains (`unitSide` with the
 * headings of several units), the top for the title, labels, edge numbers and unit headings, below for the labels,
 * the captions and the zoom toolbar. It follows the number of units only: chains, mode and side must not move the
 * screen.
 */
export const STAGE_ROOM = { side: 72, unitSide: 116, top: 144, labels: 56, toolbar: 56 } as const;

/** A stage lower than this says its captions in one line, so that the screen keeps its size. */
export const SHORT_STAGE = 900;
/** The height of that line. */
export const SHORT_CAPTIONS = 24;
export const isShortStage = ({ height }: Size) => height < SHORT_STAGE;

/**
 * The whole screen in the free part of a stage, above the captions: a block of the given height, or one line on a
 * short stage. Nothing that is drawn or said goes in: a fit that followed it could chase itself.
 */
export function fitStage(
  grid: { width: number; height: number },
  size: Size,
  { captions, units }: { captions: number; units: number },
  limits: { min: number; max: number },
): ViewTransform {
  const side = units > 1 ? STAGE_ROOM.unitSide : STAGE_ROOM.side;
  const block = isShortStage(size) ? SHORT_CAPTIONS : captions;
  const width = Math.max(1, size.width - side * 2);
  const height = Math.max(1, size.height - STAGE_ROOM.top - STAGE_ROOM.labels - block - STAGE_ROOM.toolbar);
  const scale = clampScale(Math.min(width / grid.width, height / grid.height), limits.min, limits.max);
  return {
    scale,
    x: (size.width - grid.width * scale) / 2,
    y: STAGE_ROOM.top + (height - grid.height * scale) / 2,
  };
}

export interface Point {
  x: number;
  y: number;
}

export interface StageLayout {
  cols: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  width: number;
  height: number;
  rear: boolean;
}

export function getStageLayout(screen: ScreenGrid & PanelPitch, rear: boolean): StageLayout {
  const { cols, rows, physicalWidthMm: w, physicalHeightMm: h } = screen;
  const cellHeight = w > 0 && h > 0 ? (CELL_WIDTH * h) / w : CELL_WIDTH;
  return { cols, rows, cellWidth: CELL_WIDTH, cellHeight, width: cols * CELL_WIDTH, height: rows * cellHeight, rear };
}

/** The column a panel is drawn in. */
const viewColumn = (layout: StageLayout, col: number) => (layout.rear ? mirrorColumn(col, layout.cols) : col);

/** A part of a screen as it is drawn: columns from the left as seen in the view, rows from the top, inclusive. */
export interface PanelWindow {
  fromCol: number;
  toCol: number;
  fromRow: number;
  toRow: number;
}

export const getFullWindow = ({ cols, rows }: Pick<StageLayout, 'cols' | 'rows'>): PanelWindow =>
  ({ fromCol: 1, toCol: cols, fromRow: 1, toRow: rows });

export function isInWindow(layout: StageLayout, window: PanelWindow, key: PanelKey): boolean {
  const { row, col } = toCell(key);
  const column = viewColumn(layout, col);
  return column >= window.fromCol && column <= window.toCol && row >= window.fromRow && row <= window.toRow;
}

/** The smallest window that holds all these panels; the whole screen for none. */
export function getViewExtent(layout: StageLayout, keys: readonly PanelKey[]): PanelWindow {
  if (keys.length === 0) return getFullWindow(layout);
  const window = { fromCol: Infinity, toCol: 0, fromRow: Infinity, toRow: 0 };
  for (const key of keys) {
    const { row, col } = toCell(key);
    const column = viewColumn(layout, col);
    window.fromCol = Math.min(window.fromCol, column);
    window.toCol = Math.max(window.toCol, column);
    window.fromRow = Math.min(window.fromRow, row);
    window.toRow = Math.max(window.toRow, row);
  }
  return window;
}

/**
 * For each connected block of these panels, its longest run in one row, nearest the middle of the block: where a name
 * of the block can stand and be on it. `row` from 1; `from` and `to` are columns as drawn.
 */
export function getBlockRuns(layout: StageLayout, keys: readonly PanelKey[]): { row: number; from: number; to: number }[] {
  const id = (row: number, column: number) => row * (layout.cols + 2) + column;
  const left = new Map(
    keys.map((key) => {
      const { row, col } = toCell(key);
      const column = viewColumn(layout, col);
      return [id(row, column), { row, column }] as const;
    }),
  );
  const runs: { row: number; from: number; to: number }[] = [];
  for (const [first, cell] of left) {
    left.delete(first);
    const block = [cell];
    // The array grows while it is walked
    for (const { row, column } of block) {
      for (const next of [id(row - 1, column), id(row + 1, column), id(row, column - 1), id(row, column + 1)]) {
        const found = left.get(next);
        if (!found) continue;
        left.delete(next);
        block.push(found);
      }
    }
    const middle = block.reduce((sum, c) => sum + c.row, 0) / block.length;
    block.sort((a, b) => a.row - b.row || a.column - b.column);
    let best = { row: cell.row, from: cell.column, to: cell.column };
    let run = best;
    for (const { row, column } of block) {
      run = row === run.row && column === run.to + 1 ? { ...run, to: column } : { row, from: column, to: column };
      const longer = run.to - run.from - (best.to - best.from);
      if (longer > 0 || (longer === 0 && Math.abs(run.row - middle) < Math.abs(best.row - middle))) best = run;
    }
    runs.push(best);
  }
  return runs;
}

/** Top left corner of a panel. */
export function getCellOrigin(layout: StageLayout, key: PanelKey): Point {
  const { row, col } = toCell(key);
  return { x: (viewColumn(layout, col) - 1) * layout.cellWidth, y: (row - 1) * layout.cellHeight };
}

export function getCellCenter(layout: StageLayout, key: PanelKey): Point {
  const { x, y } = getCellOrigin(layout, key);
  return { x: x + layout.cellWidth / 2, y: y + layout.cellHeight / 2 };
}

/** Where a chain passes through a panel. */
export function getChainPoint(layout: StageLayout, key: PanelKey): Point {
  const { x, y } = getCellCenter(layout, key);
  return { x: x + CHAIN_SHIFT, y };
}

/** The panel under a world point, also a removed one; null outside the grid. */
export function getPanelAt(layout: StageLayout, x: number, y: number): PanelKey | null {
  const column = Math.floor(x / layout.cellWidth) + 1;
  const row = Math.floor(y / layout.cellHeight) + 1;
  if (column < 1 || column > layout.cols || row < 1 || row > layout.rows) return null;
  return panelKey(row, layout.rear ? mirrorColumn(column, layout.cols) : column);
}

export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface ChainAnchor extends Point {
  side: Side | 'inside';
}

/** The side of the screen a chain comes from or leaves to, when it goes on as it starts or ends. */
function getHeading(from: Point, to: Point): Side {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dy) >= Math.abs(dx)) return dy > 0 ? 'bottom' : 'top';
  return dx > 0 ? 'right' : 'left';
}

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
const SIDES: readonly Side[] = ['bottom', 'top', 'left', 'right'];

function isOnEdge(layout: StageLayout, key: PanelKey, side: Side): boolean {
  const { row, col } = toCell(key);
  const column = viewColumn(layout, col);
  if (side === 'top') return row === 1;
  if (side === 'bottom') return row === layout.rows;
  return column === (side === 'left' ? 1 : layout.cols);
}

/** The label of a chain at `key`: outside the screen where the panel has a free edge, else inside the panel. */
function getAnchor(layout: StageLayout, key: PanelKey, preferred: Side, taken: Side | null): ChainAnchor {
  const point = getChainPoint(layout, key);
  const side = [preferred, ...SIDES].find((s) => s !== taken && isOnEdge(layout, key, s));
  switch (side) {
    case 'top':
      return { side, x: point.x, y: -OUTSIDE_Y };
    case 'bottom':
      return { side, x: point.x, y: layout.height + OUTSIDE_Y };
    case 'left':
      return { side, x: -OUTSIDE_X, y: point.y };
    case 'right':
      return { side, x: layout.width + OUTSIDE_X, y: point.y };
    default:
      return { side: 'inside', x: point.x, y: point.y + (taken === null ? INSIDE : -INSIDE) * layout.cellHeight };
  }
}

export interface Arrow extends Point {
  angle: number; // Radians, 0 points right
}

export interface ChainShape {
  panels: Point[];       // The chain points, in order
  start: ChainAnchor;
  end: ChainAnchor | null;
  arrows: Arrow[];       // One on every step, halfway
}

/** `endBox`: the chain ends in a label of its own (a backup port). */
export function getChainShape(layout: StageLayout, chain: readonly PanelKey[], endBox: boolean): ChainShape | null {
  if (chain.length === 0) return null;
  const panels = chain.map((key) => getChainPoint(layout, key));
  const first = panels[0]!;
  const last = panels[panels.length - 1]!;
  const single = panels.length === 1;
  const startSide = single ? 'bottom' : OPPOSITE[getHeading(first, panels[1]!)];
  const start = getAnchor(layout, chain[0]!, startSide, null);
  const endSide = single ? 'top' : getHeading(panels[panels.length - 2]!, last);
  // A label inside a panel of its own does not collide with the one at the start
  const taken = chain[chain.length - 1] === chain[0] && start.side !== 'inside' ? start.side : null;
  const same = endBox ? getAnchor(layout, chain[chain.length - 1]!, endSide, taken) : null;
  const end = same && same.x === start.x && same.y === start.y
    ? getAnchor(layout, chain[chain.length - 1]!, endSide, start.side === 'inside' ? 'bottom' : start.side)
    : same;
  const arrows = panels.slice(1).map((to, i): Arrow => {
    const from = panels[i]!;
    return { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, angle: Math.atan2(to.y - from.y, to.x - from.x) };
  });
  return { panels, start, end, arrows };
}

export interface UnitGroups {
  axis: 'columns' | 'rows';
  /** In the order they stand on the stage; `from` and `to` are columns or rows as drawn, from 1. */
  groups: { unit: number; from: number; to: number }[];
}

/**
 * The parts of the screen that each unit feeds, when there are several and they stand beside each other (in columns,
 * else in rows). Null when they are mixed: a heading would then claim panels of another unit.
 */
export function getUnitGroups(
  layout: StageLayout,
  chains: readonly { unit?: number; panels: readonly PanelKey[] }[],
): UnitGroups | null {
  const extents = new Map<number, { columns: [number, number]; rows: [number, number] }>();
  for (const { unit, panels } of chains) {
    if (unit === undefined) continue;
    for (const key of panels) {
      const { row, col } = toCell(key);
      const column = viewColumn(layout, col);
      let extent = extents.get(unit);
      if (!extent) extents.set(unit, (extent = { columns: [column, column], rows: [row, row] }));
      extent.columns = [Math.min(extent.columns[0], column), Math.max(extent.columns[1], column)];
      extent.rows = [Math.min(extent.rows[0], row), Math.max(extent.rows[1], row)];
    }
  }
  if (extents.size < 2) return null;
  for (const axis of ['columns', 'rows'] as const) {
    const groups = [...extents]
      .map(([unit, extent]) => ({ unit, from: extent[axis][0], to: extent[axis][1] }))
      .sort((a, b) => a.from - b.from);
    if (groups.every((group, i) => i === 0 || group.from > groups[i - 1]!.to)) return { axis, groups };
  }
  return null;
}

/** The first chain that holds the panel, -1 for none. */
export function getChainAt(chains: readonly { panels: readonly PanelKey[] }[], panel: PanelKey): number {
  return chains.findIndex((chain) => chain.panels.includes(panel));
}
