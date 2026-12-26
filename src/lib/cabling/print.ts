// How the cabling of a screen goes on paper: which drawings it takes, which chains each shows and lists, and what
// is offered for print at all. Pure. Sizes are in points of an A4 page, or in pixels of the stage that draws them.
import type { CablingMode, CablingSetup, PanelKey } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { formatCount } from '../names';
import type { CablingColors } from './colors';
import type { StageScene } from './draw';
import { CELL_WIDTH, getFullWindow, getViewExtent, isInWindow, type PanelWindow, type StageLayout } from './layout';
import { getScreenCablingState, type ScreenCablingState } from './screenState';
import { getUnitLetter } from './text';
import type { StageChain } from './view';

/** Black on white, readable in a black and white print too. */
export const PRINT_COLORS: CablingColors = {
  background: '#ffffff',
  panel: '#ffffff',
  panelLine: '#9ca3af',
  screenLine: '#374151',
  hole: '#ffffff',
  holeStripe: '#9ca3af',
  label: '#6b7280',
  text: '#111827',
  darkText: '#ffffff',
  box: '#ffffff',
  accent: '#111827',
  warning: '#6b7280',
  danger: '#b91c1c',
};

/** The chain colors of the board for paper, in the order of the ones on screen. */
export const PRINT_CHAIN_COLORS = [
  '#1d4ed8', '#0f766e', '#7e22ce', '#be185d', '#4d7c0f', '#111827', '#92400e', '#0e7490', '#4338ca', '#475569',
] as const;

/** Points of an A4 page per pixel of a drawing: its labels then print at 6 to 10 pt. */
export const PRINT_UNIT = 0.7;
/** The content width of a page. */
export const DRAWING_WIDTH = 773.89;
/** The height of a drawing with the list below it, and of one with a page of its own. */
export const INLINE_HEIGHT = 230;
export const PAGE_DRAWING_HEIGHT = 390;
/** Room for the labels beside a drawing and above and below it, in pixels of the stage. */
const SIDES = 120;
const ENDS = 130;
/** A panel smaller than this cannot take the labels of the chains. */
const MIN_CELL_WIDTH = 18;
const MIN_CELL_HEIGHT = 16;

const columnsOf = (window: PanelWindow) => window.toCol - window.fromCol + 1;
const rowsOf = (window: PanelWindow) => window.toRow - window.fromRow + 1;

/** The zoom at which this part of a screen is drawn into a box of this height. */
export function getPrintScale(window: PanelWindow, cellHeight: number, height: number): number {
  return Math.min(
    1,
    (DRAWING_WIDTH / PRINT_UNIT - SIDES) / (columnsOf(window) * CELL_WIDTH),
    (height / PRINT_UNIT - ENDS) / (rowsOf(window) * cellHeight),
  );
}

export function isReadable(window: PanelWindow, cellHeight: number, height: number): boolean {
  const scale = getPrintScale(window, cellHeight, height);
  return scale * CELL_WIDTH >= MIN_CELL_WIDTH && scale * cellHeight >= MIN_CELL_HEIGHT;
}

/** Equal parts, each large enough to be read on a page of its own; row by row as they are seen. */
export function splitWindow(window: PanelWindow, cellHeight: number): PanelWindow[] {
  const scale = Math.max(MIN_CELL_WIDTH / CELL_WIDTH, MIN_CELL_HEIGHT / cellHeight);
  const maxCols = Math.max(1, Math.floor((DRAWING_WIDTH / PRINT_UNIT - SIDES) / (CELL_WIDTH * scale)));
  const maxRows = Math.max(1, Math.floor((PAGE_DRAWING_HEIGHT / PRINT_UNIT - ENDS) / (cellHeight * scale)));
  const cut = (from: number, to: number, max: number): [number, number][] => {
    const size = Math.ceil((to - from + 1) / Math.ceil((to - from + 1) / max));
    const parts: [number, number][] = [];
    for (let at = from; at <= to; at += size) parts.push([at, Math.min(to, at + size - 1)]);
    return parts;
  };
  return cut(window.fromRow, window.toRow, maxRows).flatMap(([fromRow, toRow]) =>
    cut(window.fromCol, window.toCol, maxCols).map(([fromCol, toCol]) => ({ fromCol, toCol, fromRow, toRow })),
  );
}

export interface PrintSection {
  /** The unit of these data chains once the project has several, 0 for those without a port; null otherwise. */
  unit: number | null;
  /** Indexes of the chains it draws and lists. */
  chains: number[];
  windows: PanelWindow[];
  /** One drawing with the list below it; otherwise a page for every drawing and the list after them. */
  inline: boolean;
}

function planDrawings(
  layout: StageLayout,
  panels: readonly PanelKey[],
  unconnected: readonly PanelKey[],
): Pick<PrintSection, 'windows' | 'inline'> {
  const whole = getFullWindow(layout);
  const { cellHeight } = layout;
  // The whole screen where it can be read, else the part that these chains cover
  if (isReadable(whole, cellHeight, INLINE_HEIGHT)) return { windows: [whole], inline: true };
  const extent = getViewExtent(layout, [...panels, ...unconnected]);
  if (isReadable(extent, cellHeight, INLINE_HEIGHT)) return { windows: [extent], inline: true };
  if (isReadable(extent, cellHeight, PAGE_DRAWING_HEIGHT)) return { windows: [extent], inline: false };
  const shown = [...panels, ...unconnected];
  // A part that holds nothing of these chains has no page
  const windows = splitWindow(extent, cellHeight).filter((part) => shown.some((key) => isInWindow(layout, part, key)));
  return { windows, inline: false };
}

/**
 * The sections of one screen in one mode: one, or one for each unit that feeds it with data. `units` is the number
 * of units of the project.
 */
export function getPrintSections(
  layout: StageLayout,
  chains: readonly StageChain[],
  unconnected: readonly PanelKey[],
  units: number,
): PrintSection[] {
  const byUnit = new Map<number | null, number[]>();
  chains.forEach((chain, i) => {
    const unit = units > 1 ? (chain.unit ?? 0) : null;
    const list = byUnit.get(unit);
    if (list) list.push(i);
    else byUnit.set(unit, [i]);
  });
  // Chains without a port come last
  const order = (unit: number | null) => (unit === 0 ? Infinity : (unit ?? 0));
  return [...byUnit]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([unit, list]) => ({
      unit,
      chains: list,
      ...planDrawings(layout, list.flatMap((i) => chains[i]!.panels), unconnected),
    }));
}

/** What the drawing of a part of a section shows. */
export function getPrintScene(
  state: Pick<ScreenCablingState, 'screen' | 'chains' | 'unconnected'>,
  layout: StageLayout,
  section: PrintSection,
  window: PanelWindow,
): StageScene {
  const own = new Set(section.chains);
  const others = new Map<string, PanelKey[]>();
  state.chains.forEach((chain, i) => {
    if (own.has(i)) return;
    const label = chain.unit === undefined ? 'No port' : `Unit ${getUnitLetter(chain.unit)}`;
    others.set(label, [...(others.get(label) ?? []), ...chain.panels]);
  });
  const whole = columnsOf(window) === layout.cols && rowsOf(window) === layout.rows;
  return {
    screen: state.screen,
    // A dot and a square on every chain: start and end stay told apart where a label finds no room
    chains: section.chains.map((i) => ({ ...state.chains[i]!, endMark: true })),
    unconnected: state.unconnected,
    picked: null,
    drawing: null,
    palette: PRINT_CHAIN_COLORS,
    dashEven: true,
    startDots: true,
    ...(whole ? {} : { window }),
    elsewhere: [...others].map(([label, panels]) => ({ label, panels })),
  };
}

// ---------- What can be printed ----------

export interface CablingEntry {
  /** "screen id|mode" */
  id: string;
  screenId: string;
  mode: CablingMode;
  label: string;
  /** "9 ports", "9 circuits" */
  meta: string;
}

const MODES: readonly CablingMode[] = ['data', 'power'];

export const getCablingId = (screenId: string, mode: CablingMode): string => `${screenId}|${mode}`;

/** A screen and mode with chains, in the order of the screens, data before power. */
export function getCablingEntries(screens: readonly PatternConfig[], cabling: CablingSetup): CablingEntry[] {
  return screens.flatMap((screen) =>
    MODES.flatMap((mode) => {
      const { length } = getScreenCablingState(screens, cabling, screen, mode).chains;
      if (length === 0) return [];
      return [{
        id: getCablingId(screen.id, mode),
        screenId: screen.id,
        mode,
        label: `${screen.screenName || 'Untitled'} - ${mode}`,
        meta: formatCount(length, mode === 'data' ? 'port' : 'circuit'),
      }];
    }),
  );
}
