// How the cabling of a screen goes on paper: which drawings it takes, which chains each shows and lists, and what
// is offered for print at all. Pure. Sizes are in points of an A4 page, or in pixels of the stage that draws them.
import type { CablingMode, CablingSetup, PanelKey } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { formatCount } from '../names';
import type { CablingColors } from './colors';
import type { StageScene } from './draw';
import { findJumpers } from './grid';
import { getBadgeRoom, getBadgeStack } from './labels';
import { CELL_WIDTH, getFullWindow, getViewExtent, isInWindow, type PanelWindow, type StageLayout } from './layout';
import { getScreenCablingState, type ScreenCablingState } from './screenState';
import { formatNameRanges, getUnitLetter } from './text';
import type { StageChain, ViewMessage } from './view';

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

/**
 * The chain colors of the board for paper, in the order of the ones on screen. The last one is not the board's gray:
 * that is the color of a chain without a port.
 */
export const PRINT_CHAIN_COLORS = [
  '#1d4ed8', '#0f766e', '#7e22ce', '#be185d', '#4d7c0f', '#111827', '#92400e', '#0e7490', '#4338ca', '#c026d3',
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

export interface CellSize {
  width: number;
  height: number;
}

/** A panel smaller than this cannot take the labels of the chains. */
const MIN_CELL: CellSize = { width: 18, height: 16 };

/**
 * The smallest panel of a drawing, in pixels of the stage: each one can take the labels of any of these chains
 * inside it, so that no label is ever left out.
 */
export function getMinCell(
  chains: readonly StageChain[],
  brief: boolean,
  inPart?: (key: PanelKey) => boolean,
): CellSize {
  const { chars, lines } = getBadgeStack(chains, brief, inPart);
  const badge = getBadgeRoom(chars, lines);
  return { width: Math.max(MIN_CELL.width, badge.width), height: Math.max(MIN_CELL.height, badge.height) };
}

const columnsOf = (window: PanelWindow) => window.toCol - window.fromCol + 1;
const rowsOf = (window: PanelWindow) => window.toRow - window.fromRow + 1;

/** The largest zoom of a drawing: flat panels are drawn larger than on the stage, their labels need the height. */
export const getLargestScale =(cellHeight: number, cell: CellSize): number =>
  Math.max(1, cell.width / CELL_WIDTH, cell.height / cellHeight);

/** The zoom at which this part of a screen is drawn into a box of this height. */
export function getPrintScale(window: PanelWindow, cellHeight: number, height: number, cell = MIN_CELL): number {
  return Math.min(
    getLargestScale(cellHeight, cell),
    (DRAWING_WIDTH / PRINT_UNIT - SIDES) / (columnsOf(window) * CELL_WIDTH),
    (height / PRINT_UNIT - ENDS) / (rowsOf(window) * cellHeight),
  );
}

export function isReadable(window: PanelWindow, cellHeight: number, height: number, cell = MIN_CELL): boolean {
  const scale = getPrintScale(window, cellHeight, height, cell);
  // A hair less than the smallest is rounding
  return scale * CELL_WIDTH >= cell.width - 0.01 && scale * cellHeight >= cell.height - 0.01;
}

/** Equal parts, each large enough to be read on a page of its own; row by row as they are seen. */
export function splitWindow(
  window: PanelWindow,
  cellHeight: number,
  cell = MIN_CELL,
  pageHeight = PAGE_DRAWING_HEIGHT,
): PanelWindow[] {
  const scale = Math.max(cell.width / CELL_WIDTH, cell.height / cellHeight);
  const maxCols = Math.max(1, Math.floor((DRAWING_WIDTH / PRINT_UNIT - SIDES) / (CELL_WIDTH * scale)));
  const maxRows = Math.max(1, Math.floor((pageHeight / PRINT_UNIT - ENDS) / (cellHeight * scale)));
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
  /** The smallest panel of its drawings. */
  cell: CellSize;
  windows: PanelWindow[];
  /** One drawing with the list below it; otherwise a page for every drawing and the list after them. */
  inline: boolean;
  /** The labels name the port without its unit: the page names it, and the drawing needs no split for it. */
  bare: boolean;
  /** The labels of circuits leave their phases to the list. */
  brief: boolean;
}

/** "A-P10" as "P10". */
const stripUnit = (label: string) => label.replace(/^[A-Z]+-/, '');

const bareChain = (chain: StageChain): StageChain =>
  ({ ...chain, label: stripUnit(chain.label), endLabel: chain.endLabel === null ? null : stripUnit(chain.endLabel) });

/** `shown` are the panels the section is about: a part without any of them has no page. */
function planDrawings(
  layout: StageLayout,
  shown: readonly PanelKey[],
  cell: CellSize,
  pageHeight: number,
): Pick<PrintSection, 'windows' | 'inline'> {
  const whole = getFullWindow(layout);
  const { cellHeight } = layout;
  // The whole screen where it can be read, else the part that these chains cover
  if (isReadable(whole, cellHeight, INLINE_HEIGHT, cell)) return { windows: [whole], inline: true };
  const extent = getViewExtent(layout, shown);
  if (isReadable(extent, cellHeight, INLINE_HEIGHT, cell)) return { windows: [extent], inline: true };
  if (isReadable(extent, cellHeight, pageHeight, cell)) return { windows: [extent], inline: false };
  const windows = splitWindow(extent, cellHeight, cell, pageHeight).filter((part) =>
    shown.some((key) => isInWindow(layout, part, key)),
  );
  return { windows, inline: false };
}

/**
 * The drawings of a section with all its labels say, or with less where that saves drawings: first the unit goes
 * from the names, and the phases are printed only where they cost none.
 */
function planSection(
  layout: StageLayout,
  shown: readonly PanelKey[],
  own: readonly StageChain[],
  unit: number | null,
  pageHeight: number,
): Pick<PrintSection, 'cell' | 'windows' | 'inline' | 'bare' | 'brief'> {
  // Power circuits say their phase after a space
  const phased = own.some((chain) => chain.label.includes(' '));
  const options = [{ bare: false }, ...(unit ? [{ bare: true }] : [])].flatMap(({ bare }) =>
    (phased ? [false, true] : [true]).map((brief) => {
      const named = bare ? own.map(bareChain) : own;
      let cell = getMinCell(named, brief);
      for (;;) {
        const plan = planDrawings(layout, shown, cell, pageHeight);
        // A part may show the end of a chain alone, which then takes both its labels
        const needed = plan.windows.reduce((height, window) => Math.max(
          height, getMinCell(named, brief, (key) => isInWindow(layout, window, key)).height,
        ), cell.height);
        if (needed <= cell.height) return { bare, brief, cell, ...plan };
        cell = { ...cell, height: needed };
      }
    }),
  );
  const cost = (option: (typeof options)[number]) => (option.inline ? 0 : option.windows.length);
  return options.reduce((best, option) => (cost(option) < cost(best) ? option : best));
}

/**
 * The sections of one screen in one mode: one, or one for each unit that feeds it with data and one for what has no
 * port. `units` is the number of units of the project, `pageHeight` the room of a drawing with a page of its own.
 */
export function getPrintSections(
  layout: StageLayout,
  chains: readonly StageChain[],
  unconnected: readonly PanelKey[],
  units: number,
  pageHeight = PAGE_DRAWING_HEIGHT,
): PrintSection[] {
  if (chains.length === 0) return [];
  const byUnit = new Map<number | null, number[]>();
  chains.forEach((chain, i) => {
    const unit = units > 1 ? (chain.unit ?? 0) : null;
    const list = byUnit.get(unit);
    if (list) list.push(i);
    else byUnit.set(unit, [i]);
  });
  // Panels that nothing feeds belong to no unit
  if (units > 1 && unconnected.length > 0 && !byUnit.has(0)) byUnit.set(0, []);
  // Chains without a port come last
  const order = (unit: number | null) => (unit === 0 ? Infinity : (unit ?? 0));
  return [...byUnit]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([unit, list]) => {
      const own = list.map((i) => chains[i]!);
      // A unit has pages only for what it feeds itself
      const loose = unit === null || unit === 0 ? unconnected : [];
      const shown = [...own.flatMap((chain) => chain.panels), ...loose];
      return { unit, chains: list, ...planSection(layout, shown, own, unit, pageHeight) };
    });
}

/**
 * What the drawing of a part of a section shows. `brief` labels say no more than the name: the list beside them has
 * the rest.
 */
export function getPrintScene(
  state: Pick<ScreenCablingState, 'screen' | 'chains' | 'unconnected'>,
  layout: StageLayout,
  section: Pick<PrintSection, 'chains'> & Partial<Pick<PrintSection, 'bare' | 'brief'>>,
  window: PanelWindow,
): StageScene {
  const brief = section.brief ?? true;
  const own = new Set(section.chains);
  const others = new Map<number | null, PanelKey[]>();
  state.chains.forEach((chain, i) => {
    if (own.has(i)) return;
    const unit = chain.unit ?? null;
    others.set(unit, [...(others.get(unit) ?? []), ...chain.panels]);
  });
  const whole = columnsOf(window) === layout.cols && rowsOf(window) === layout.rows;
  return {
    screen: state.screen,
    // A dot and a square on every chain tell start and end apart
    chains: section.chains.map((i) => {
      const chain = state.chains[i]!;
      return { ...(section.bare ? bareChain(chain) : chain), endMark: true };
    }),
    unconnected: state.unconnected,
    picked: null,
    drawing: null,
    palette: PRINT_CHAIN_COLORS,
    paper: { brief },
    ...(whole ? {} : { window }),
    elsewhere: [...others].map(([unit, panels]) =>
      unit === null
        ? { label: 'No port', short: '-', panels }
        : { label: `Unit ${getUnitLetter(unit)}`, short: getUnitLetter(unit), panels },
    ),
  };
}

export interface PrintMessage {
  tone: ViewMessage['tone'];
  text: string;
  /** How many errors or warnings it says. */
  count: number;
}

/** The messages of a screen as paper says them: chains with the same error are named together. */
export function groupMessages(messages: readonly ViewMessage[]): PrintMessage[] {
  const names = new Map<string, string[]>();
  for (const { group } of messages) {
    if (!group) continue;
    const list = names.get(group.body);
    if (list) list.push(group.name);
    else names.set(group.body, [group.name]);
  }
  const said = new Set<string>();
  return messages.flatMap(({ tone, text, group }) => {
    const list = group ? names.get(group.body)! : [];
    if (list.length < 2) return [{ tone, text, count: 1 }];
    if (said.has(group!.body)) return [];
    said.add(group!.body);
    return [{ tone, text: `${formatNameRanges(list)}: ${group!.body}`, count: list.length }];
  });
}

/** What is on one drawing, so that its legend explains that and nothing else. */
export function getDrawingMarks(scene: StageScene, layout: StageLayout) {
  const inPart = (key: PanelKey) => !scene.window || isInWindow(layout, scene.window, key);
  const chains = scene.chains.filter((chain) => chain.panels.some(inPart));
  return {
    chains: chains.length > 0,
    backup: chains.some((chain) => chain.endLabel !== null && inPart(chain.panels[chain.panels.length - 1]!)),
    gaps: chains.some((chain) => findJumpers(chain.panels, scene.screen).some((j) => j.crossesGap && inPart(j.to))),
    unconnected: scene.unconnected.some(inPart),
    elsewhere: (scene.elsewhere ?? []).some((other) => other.panels.some(inPart)),
    loose: chains.some((chain) => chain.loose),
    over: chains.some((chain) => chain.level === 'over'),
  };
}

export type DrawingMarks = ReturnType<typeof getDrawingMarks>;

// ---------- What can be printed ----------

export interface CablingEntry {
  /** "screen id|mode" */
  id: string;
  screenId: string;
  mode: CablingMode;
  label: string;
  /** "9 ports", "9 circuits", "10 ports, 10 without a port" */
  meta: string;
}

const MODES: readonly CablingMode[] = ['data', 'power'];

export const getCablingId = (screenId: string, mode: CablingMode): string => `${screenId}|${mode}`;

/** A screen and mode with chains, in the order of the screens, data before power. */
export function getCablingEntries(screens: readonly PatternConfig[], cabling: CablingSetup): CablingEntry[] {
  return screens.flatMap((screen) =>
    MODES.flatMap((mode) => {
      const { chains } = getScreenCablingState(screens, cabling, screen, mode);
      if (chains.length === 0) return [];
      const loose = chains.filter((chain) => chain.loose).length;
      const count = formatCount(chains.length - loose, mode === 'data' ? 'port' : 'circuit');
      return [{
        id: getCablingId(screen.id, mode),
        screenId: screen.id,
        mode,
        label: `${screen.screenName || 'Untitled'} - ${mode}`,
        meta: loose > 0 ? `${count}, ${loose} without a port` : count,
      }];
    }),
  );
}
