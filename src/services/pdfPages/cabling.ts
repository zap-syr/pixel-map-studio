/**
 * "Data cabling" and "Power cabling": the pages people plug the cables by (pure). Seen from the rear. Every figure
 * and message is the one of the screen; this module only places them.
 */
import { MAX_IMBALANCE } from '../../lib/cabling/checks';
import type { StageScene } from '../../lib/cabling/draw';
import { countCables, findJumpers, getPresentMask, mirrorColumn, toCell } from '../../lib/cabling/grid';
import { getStageLayout, type PanelWindow, type StageLayout } from '../../lib/cabling/layout';
import { getPhaseNames, LINE_NAMES } from '../../lib/cabling/power';
import {
  getCablingId, getDrawingMarks, getPrintScale, getPrintScene, getPrintSections, INLINE_HEIGHT, PAGE_DRAWING_HEIGHT,
  PRINT_UNIT, type PrintSection,
} from '../../lib/cabling/print';
import { getScreenCablingState, type ScreenCablingState } from '../../lib/cabling/screenState';
import {
  formatCalculatedNote, formatCircuit, formatControllerName, formatDataAssumptions, formatDataCables,
  formatDrawingLegend, formatImbalance, formatInt, formatJumperLength, formatLimitAssumption, formatNotCounted,
  formatPanelAssumptions, formatPartOf, formatPowerCables, formatSupplyAssumptions, formatUnitCables,
  formatUnitLetters, formatUnverified, formatViewNote, getUnitLetter, NO_CONTROLLER_TEXT, NO_PORT_LIMIT_TEXT,
  NO_POWER_TEXT, PRINT_NOTICE, VOLTAGE_TEXT,
} from '../../lib/cabling/text';
import { formatKilowatts, formatLoadCell } from '../../lib/cabling/view';
import { formatCount } from '../../lib/names';
import { countActivePanels } from '../../lib/panels';
import { formatDecimal } from '../../lib/projectionLayout';
import type { RenderedImage } from '../../lib/renderImages';
import { getScreenMetrics } from '../../lib/screenLabels';
import type { CablingMode, CablingSetup, PanelKey } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { getImageId } from '../pdfLayout';
import { checkMark, markItems, markWidth, noteItems, statItems, titleItems, type Note } from './parts';
import { AREA, COLORS, textItem, wrapText, type Measure, type PageItem, type Sheet } from './sheet';
import { continuedCaption, ROW_H, splitRows, tableItems, type RowStyle } from './table';

const TOP = AREA.y + 64;
/** Where a page that continues a list starts, under its title. */
const CONTINUED_TOP = AREA.y + 34;
const BOTTOM = AREA.y + AREA.h;
const GAP = 10;
/** Tighter than on other pages: a list of nine circuits and its notes go on one sheet. */
const LINE = 11.5;
/** Below this height the drawing is not made smaller to keep the list on one page. */
const PICTURE_MIN = 150;
/** Its height when the list goes on to another page anyway. */
const PICTURE_SPLIT = 200;
/** The two columns of the list. */
const TABLE_W = 378;
const TABLE_GAP = AREA.w - 2 * TABLE_W;
/** Two lines of the list, side by side. */
const CARRIED_ROWS = 4;
/** Panels that nothing feeds, named one by one. */
const MAX_LISTED_PANELS = 8;
const NOTICE_SIZE = 9.5;
const NOTICE_LINE = 12;
const VIEW_MARK = 'REAR VIEW';

const DATA_HEAD = ['Port', 'Backup', 'Panels', 'Pixels', 'Load', 'First (row,col)', 'Last (row,col)'];
const DATA_WIDTHS = [42, 42, 38, 52, 62, 71, 71];
const POWER_HEAD = ['Circuit', 'Phase', 'Panels', 'Max W', 'Average W', 'A', 'Load'];
const POWER_WIDTHS = [48, 48, 44, 64, 64, 42, 68];

export interface CablingDrawingJob {
  /** Of the image among those of the document. */
  id: string;
  window: PanelWindow;
  scene: StageScene;
  layout: StageLayout;
  scale: number;
}

export interface CablingPagePlan {
  state: ScreenCablingState;
  cabling: CablingSetup;
  mode: CablingMode;
  layout: StageLayout;
  sections: { section: PrintSection; drawings: CablingDrawingJob[] }[];
}

/**
 * The sections and drawings of one screen in one mode. The builder of the images and the layout of the pages both
 * ask, and get the same.
 */
export function planCablingPage(
  screens: readonly PatternConfig[],
  cabling: CablingSetup,
  screen: PatternConfig,
  mode: CablingMode,
): CablingPagePlan {
  const state = getScreenCablingState(screens, cabling, screen, mode);
  const layout = getStageLayout(screen, true);
  const units = mode === 'data' ? state.data.result.units.length : 1;
  const sections = getPrintSections(layout, state.chains, state.unconnected, units).map((section, s) => ({
    section,
    drawings: section.windows.map((window, d): CablingDrawingJob => ({
      id: getImageId('cabling', `${getCablingId(screen.id, mode)}|${s}|${d}`),
      window,
      scene: getPrintScene(state, layout, section, window),
      layout,
      scale: getPrintScale(
        window, layout.cellHeight, section.inline ? INLINE_HEIGHT : PAGE_DRAWING_HEIGHT, section.cell,
      ),
    })),
  }));
  return { state, cabling, mode, layout, sections };
}

/** "1,1", the label of a panel on the test pattern; "-" for none. */
const panelName = (key: PanelKey | undefined): string => key ?? '-';

interface TableData {
  head: string[];
  widths: number[];
  rows: string[][];
  styles: (RowStyle | undefined)[];
  /** "ports" or "circuits", for the caption of a continued table. */
  what: string;
}

// Bold black, not red: it has to stand out in a print without colors too
const OVER: RowStyle = { bold: true };

function dataTable({ state }: CablingPagePlan, section: PrintSection): TableData {
  const rows: string[][] = [];
  const styles: (RowStyle | undefined)[] = [];
  for (const i of section.chains) {
    const { label, endLabel } = state.chains[i]!;
    const { panels, load } = state.dataResult.chains[i]!;
    const over = load?.level === 'over';
    rows.push([
      label,
      endLabel ?? '-',
      `${panels.length}`,
      load ? formatInt(load.px) : '-',
      load ? `${load.percent}%${over ? ' OVER' : ''}` : '-',
      panelName(panels[0]),
      panelName(panels.at(-1)),
    ]);
    styles.push(over ? OVER : undefined);
  }
  return { head: DATA_HEAD, widths: DATA_WIDTHS, rows, styles, what: 'ports' };
}

function powerTable({ state, cabling }: CablingPagePlan, section: PrintSection): TableData {
  const names = getPhaseNames(cabling.supply);
  const rows: string[][] = [];
  const styles: (RowStyle | undefined)[] = [];
  for (const i of section.chains) {
    const { circuit, phase, panels, load } = state.powerResult.chains[i]!;
    const over = load?.level === 'over';
    rows.push([
      formatCircuit(circuit),
      phase === null ? '-' : names[phase]!,
      `${panels.length}`,
      load ? formatInt(load.watts) : '-',
      load?.avgWatts == null ? '-' : formatInt(load.avgWatts),
      load ? load.amps.toFixed(1) : '-',
      `${formatLoadCell(load)}${over ? ' OVER' : ''}`,
    ]);
    styles.push(over ? OVER : undefined);
  }
  return { head: POWER_HEAD, widths: POWER_WIDTHS, rows, styles, what: 'circuits' };
}

const ascending = (numbers: ReadonlySet<number>) => [...numbers].sort((a, b) => a - b);

/** What a unit feeds, by its own panels alone: whole columns or rows are named, else the panels are counted. */
function describeArea(panels: readonly PanelKey[], screen: PatternConfig): [label: string, value: string] {
  const cols = new Set<number>();
  const rows = new Set<number>();
  for (const key of panels) {
    const { row, col } = toCell(key);
    cols.add(col);
    rows.add(row);
  }
  let inColumns = 0;
  let inRows = 0;
  getPresentMask(screen).forEach((present, i) => {
    if (!present) return;
    if (cols.has((i % screen.cols) + 1)) inColumns++;
    if (rows.has(Math.floor(i / screen.cols) + 1)) inRows++;
  });
  const own = new Set(panels).size;
  if (inColumns === own) return ['Columns on this unit', formatPartOf(ascending(cols), screen.cols)];
  if (inRows === own) return ['Rows on this unit', formatPartOf(ascending(rows), screen.rows)];
  return ['Panels on this unit', `${own} of ${countActivePanels(screen)}`];
}

function dataStats(plan: CablingPagePlan, section: PrintSection): [string, string][] {
  const { state, cabling } = plan;
  const { screen } = state;
  const setup = cabling.controller;
  const signal = `${formatDecimal(setup.frameRate)} Hz, ${setup.bitDepth} bit${setup.lowLatency ? ', low latency' : ''}`;
  const chains = section.chains.map((i) => state.chains[i]!);
  const ported = chains.filter((c) => !c.loose).length;
  const spare = chains.filter((c) => c.endLabel !== null).length;
  const loose = chains.length - ported;
  const ports = [
    `${ported} main`,
    ...(spare > 0 ? [`${spare} backup`] : []),
    ...(loose > 0 ? [`${loose} without a port`] : []),
  ].join(', ');
  const controller: [string, string] = ['Controller', setup.family ? formatControllerName(setup) : '-'];
  const [resolution, size] = getScreenMetrics(screen) as [string, string, string];

  if (section.unit === null) {
    const active = countActivePanels(screen);
    const full = active === screen.cols * screen.rows;
    return [
      controller,
      ['Signal', signal],
      ['Screen resolution', resolution],
      ['Size', size],
      ['Panels (W x H)', `${screen.cols} x ${screen.rows}${full ? '' : `, ${active} panels`}`],
      ['Ports', ports],
    ];
  }
  if (section.unit === 0) {
    return [
      controller,
      ['Signal', signal],
      ['Chains without a port', `${loose}`],
      ['Panels not connected', `${state.unconnected.length}`],
    ];
  }
  const used = [...new Set(state.chains.flatMap((c) => (c.unit === undefined ? [] : [c.unit])))].sort((a, b) => a - b);
  const unit = state.data.result.units[section.unit - 1]!;
  const load = `${formatInt(unit.px)} px${unit.percent === null ? '' : `, ${unit.percent}%`}`;
  return [
    controller,
    ['Units of this screen', formatUnitLetters(used)],
    ['Signal', signal],
    describeArea(section.chains.flatMap((i) => state.dataResult.chains[i]!.panels), screen),
    ['Ports', ports],
    ['Unit load', load],
  ];
}

function powerStats({ state }: CablingPagePlan): [string, string][] {
  const { totals, phases } = state.powerResult;
  if (!totals) return [['Loads', 'no result']];
  const current: [string, string] = phases
    ? [`Load per phase, ${LINE_NAMES.join(' / ')}`, `${phases.amps.map((a) => a.toFixed(1)).join(' / ')} A`]
    : ['Current', `${totals.amps.toFixed(1)} A`];
  return [
    ['Max power', formatKilowatts(totals.maxW)],
    ['Average power', totals.avgW === null ? '-' : formatKilowatts(totals.avgW)],
    ['Apparent power', `${formatDecimal(Math.round(totals.kVA * 10) / 10)} kVA`],
    current,
    ['Heat at max', `${formatInt(totals.btuPerHour)} BTU/h`],
    ['Weight of panels', totals.weightKg === null ? '-' : `${formatInt(totals.weightKg)} kg`],
  ];
}

/** The jumpers that cross removed panels, by length. */
function gapSentence(plan: CablingPagePlan, section: PrintSection): string {
  const { screen } = plan.state;
  const lengths = new Map<string, number>();
  for (const i of section.chains) {
    for (const jumper of findJumpers(plan.state.chains[i]!.panels, screen)) {
      if (!jumper.crossesGap) continue;
      const length = formatJumperLength(jumper.lengthMm);
      lengths.set(length, (lengths.get(length) ?? 0) + 1);
    }
  }
  const total = [...lengths.values()].reduce((sum, n) => sum + n, 0);
  if (total === 0) return '';
  const listed = [...lengths].map(([length, n]) => (n === 1 ? length : `${length} x ${n}`)).join(', ');
  const cross = total === 1 ? '1 jumper crosses' : `${total} jumpers cross`;
  return ` ${cross} removed panels (${listed} between panel centers), so those cables must be longer.`;
}

/** What the marks of this drawing mean and from where it is seen. */
function drawingNote(plan: CablingPagePlan, drawing: CablingDrawingJob): Note {
  const legend = formatDrawingLegend(plan.mode, getDrawingMarks(drawing.scene, plan.layout));
  return { lead: 'Drawing:', text: [legend, formatViewNote(true)].filter(Boolean).join(' ') };
}

/**
 * What must be read before a cable is plugged: the errors of the screen and the panels that nothing feeds. They stand
 * on the first page, under the drawing.
 */
function alertNotes({ messages, unconnected }: ScreenCablingState): Note[] {
  const errors = messages.filter((m) => m.tone === 'error').map((m): Note => ({ lead: 'Error:', text: m.text, bold: true }));
  if (unconnected.length === 0) return errors;
  const listed = unconnected.slice(0, MAX_LISTED_PANELS).join('  ');
  const more = unconnected.length - MAX_LISTED_PANELS;
  const text =
    `${formatCount(unconnected.length, 'panel')}, row,column: ${listed}${more > 0 ? ` and ${more} more` : ''}.`;
  return [...errors, { lead: 'Not connected:', text, bold: true }];
}

const warningNotes = ({ messages }: ScreenCablingState): Note[] =>
  messages.filter((m) => m.tone !== 'error').map((m) => ({ lead: 'Warning:', text: m.text }));

/** A label always has a place in its panel; the length of a jumper may have none. */
function hiddenNotes(images: readonly (RenderedImage | undefined)[]): Note[] {
  return images.some((i) => i?.hiddenLengths) ? [{ text: 'Some jumper lengths have no room on the drawing.' }] : [];
}

/** What the figures rest on that no data sheet confirms, as one note. */
const unverifiedNotes = (texts: readonly string[]): Note[] =>
  texts.length > 0 ? [{ lead: 'Not confirmed:', text: texts.join(' ') }] : [];

function dataNotes(plan: CablingPagePlan, section: PrintSection): Note[] {
  const { state, cabling } = plan;
  const { capacity, problem, units, unverified } = state.data.result;
  const chains = section.chains.map((i) => state.chains[i]!);
  const count = { jumpers: countCables(chains).jumpers, chains: chains.filter((c) => !c.loose).length };
  const backup = chains.some((c) => c.endLabel !== null);
  const unitPage = Boolean(section.unit);
  // Chains without a port have no run to one
  const cables =
    count.chains === 0 ? `${formatCount(count.jumpers, 'jumper')}.`
    : unitPage ? formatUnitCables(count, backup)
    : formatDataCables(count, backup, state.screen);
  const perUnit =
    units.length > 1 && capacity?.totalPx != null ? ` One unit carries ${formatInt(capacity.totalPx)} px.` : '';
  return [
    ...(chains.length > 0
      ? [{ lead: unitPage ? 'Cables on this unit:' : 'Cables:', text: `${cables}${gapSentence(plan, section)}` }]
      : []),
    capacity
      ? { lead: 'Assumptions:', text: `${formatDataAssumptions(cabling.controller, capacity)}${perUnit}` }
      : {
          lead: 'Warning:',
          text: problem === 'no-controller' ? NO_CONTROLLER_TEXT : NO_PORT_LIMIT_TEXT,
        },
    ...unverifiedNotes(formatUnverified(unverified)),
  ];
}

function powerNotes(plan: CablingPagePlan, section: PrintSection): Note[] {
  const { state, cabling } = plan;
  const { supply } = cabling;
  const { limit, problem } = state.powerResult;
  const panel = state.own.panelPower;
  const chains = section.chains.map((i) => state.chains[i]!);
  const { project, projectFindings } = state.power;
  const calculated =
    limit?.by === 'maker' && panel.maxW !== null ? ` ${formatCalculatedNote(panel.maxW, limit)}` : '';
  // With the panel on one line: the sheet has to hold the list too
  const limited = limit ? ` ${formatLimitAssumption(limit)}${calculated}` : '';
  const sum = project.phases;
  const missing = project.missing.map((s) => s.name);
  return [
    { lead: 'Cables:', text: `${formatPowerCables(countCables(chains))}${gapSentence(plan, section)}` },
    { lead: 'Supply:', text: formatSupplyAssumptions(supply, panel) },
    { lead: 'Panel:', text: `${formatPanelAssumptions(panel)}${limited}` },
    ...(limit ? [] : [{ lead: 'Warning:', text: problem === 'voltage' ? VOLTAGE_TEXT : NO_POWER_TEXT }]),
    ...(sum
      ? [{
          lead: 'Project, all screens:',
          text:
            `${sum.amps.map((a, i) => `${LINE_NAMES[i]} ${a.toFixed(1)} A`).join(', ')}, ` +
            `${formatImbalance(sum.imbalance, MAX_IMBALANCE)}.`,
          bold: projectFindings.length > 0,
        }]
      : []),
    ...(sum && missing.length > 0 ? [{ lead: 'Warning:', text: formatNotCounted(missing) }] : []),
    ...unverifiedNotes(formatUnverified(limit?.unverified ?? [])),
  ];
}

/** One item for every line of the notes; a long note wraps beside its lead. */
function wrapNotes(measure: Measure, notes: readonly Note[]): Note[] {
  return notes.flatMap(({ lead, text, color, bold }) => {
    const indent = lead ? measure(`${lead} `, NOTICE_SIZE, true) : 0;
    return wrapText(measure, text, AREA.w - indent, NOTICE_SIZE, bold ?? false).map(
      (line, i): Note => ({ ...(i === 0 && lead ? { lead } : {}), text: line, color, bold }),
    );
  });
}

/** The boxed planning notice at the bottom of every power page. */
function noticeBox(measure: Measure): { items: PageItem[]; height: number } {
  const lines = wrapText(measure, PRINT_NOTICE, AREA.w - 16, NOTICE_SIZE, false);
  const height = lines.length * NOTICE_LINE + 10;
  const y = BOTTOM - height;
  return {
    height,
    items: [
      { kind: 'rect', box: { x: AREA.x, y, w: AREA.w, h: height }, stroke: COLORS.frame, lineWidth: 0.8 },
      ...lines.flatMap((line, i) => textItem(measure, AREA.x + 8, y + 14 + i * NOTICE_LINE, line, NOTICE_SIZE)),
    ],
  };
}

/** The drawing at the size its labels were made for, smaller if the box asks, centered from the top of the box. */
function pictureItem(id: string, image: RenderedImage, y: number, maxHeight: number) {
  const natural = { w: image.width * PRINT_UNIT, h: image.height * PRINT_UNIT };
  const k = Math.min(1, AREA.w / natural.w, maxHeight / natural.h);
  const box = { x: AREA.x + (AREA.w - natural.w * k) / 2, y, w: natural.w * k, h: natural.h * k };
  return { item: { kind: 'image', key: id, box } as PageItem, height: box.h };
}

const naturalHeight = (image: RenderedImage) =>
  Math.min(image.height * PRINT_UNIT, (AREA.w * image.height) / image.width);

interface ListInput {
  /** Of the first page, and of the ones that continue it. */
  header: PageItem[];
  continued: PageItem[];
  picture: { id: string; image: RenderedImage } | null;
  /** Under the drawing, before the list. */
  alerts: Note[];
  table: TableData;
  notes: Note[];
  /** Height kept free at the bottom of every page, and what goes there. */
  foot: { items: PageItem[]; height: number };
  /** Whose table a continued one is. */
  caption: string;
}

/**
 * The page with the header, the drawing if it shares it, the errors, the list and the notes. What does not fit goes
 * on to further pages: the notes first, so that the drawing keeps its list beside it as long as that is possible.
 */
function listPages(measure: Measure, input: ListInput): PageItem[][] {
  const { header, continued, picture, table, foot, caption } = input;
  const floor = BOTTOM - (foot.height > 0 ? foot.height + GAP : 0);
  const alerts = wrapNotes(measure, input.alerts);
  const lines = wrapNotes(measure, input.notes);
  const tableH = table.rows.length > 0 ? (Math.ceil(table.rows.length / 2) + 1) * ROW_H : 0;
  const alertsH = alerts.length > 0 ? alerts.length * LINE + GAP : 0;

  const pages: PageItem[][] = [[...header]];
  let y = TOP;
  const newPage = () => {
    pages.push([...continued]);
    y = CONTINUED_TOP;
  };
  const page = () => pages[pages.length - 1]!;

  if (picture) {
    const natural = naturalHeight(picture.image);
    const least = Math.min(PICTURE_MIN, natural);
    const room = floor - TOP - GAP - alertsH;
    const withList = room - tableH;
    const withAll = withList - GAP - lines.length * LINE;
    const height = withAll >= least ? withAll : withList >= least ? withList : PICTURE_SPLIT;
    // The errors stay under it on the first page
    const drawn = pictureItem(picture.id, picture.image, y, Math.min(natural, height, Math.max(room, PICTURE_MIN)));
    page().push(drawn.item);
    y += drawn.height + GAP;
  }

  const addNotes = (notes: readonly Note[]) => {
    for (let from = 0; from < notes.length; ) {
      const count = Math.floor((floor - y) / LINE);
      if (count < 1) {
        newPage();
        continue;
      }
      const part = notes.slice(from, from + count);
      page().push(...noteItems(measure, y, part, LINE));
      y += part.length * LINE;
      from += part.length;
    }
  };

  const addTable = () => {
    if (table.rows.length === 0) return;
    // A page holds rows side by side, under a header and, on a later page, a caption
    const capacity = (top: number, captioned: boolean) =>
      Math.max(0, 2 * (Math.floor((floor - top) / ROW_H) - (captioned ? 2 : 1)));
    const chunks = splitRows(table.rows.length, capacity(y, pages.length > 1), capacity(CONTINUED_TOP, true));
    // Notes alone on a page say little: the last rows go over with them
    const last = chunks.at(-1)!;
    const top = chunks.length > 1 ? CONTINUED_TOP : y;
    const head = chunks.length > 1 || pages.length > 1 ? 2 : 1;
    const end = top + (Math.ceil(last / 2) + head) * ROW_H + GAP + lines.length * LINE;
    if (end > floor && last > CARRIED_ROWS) chunks.splice(-1, 1, last - CARRIED_ROWS, CARRIED_ROWS);
    let start = 0;
    chunks.forEach((count, i) => {
      if (i > 0) newPage();
      if (count === 0) return;
      const left = Math.ceil(count / 2);
      const title = pages.length > 1 ? continuedCaption(measure, TABLE_W, caption, table.what) : undefined;
      [[start, left], [start + left, count - left]].forEach(([from, size], column) => {
        if (size! === 0) return;
        const x = AREA.x + column * (TABLE_W + TABLE_GAP);
        const rows = table.rows.slice(from!, from! + size!);
        const styles = table.styles.slice(from!, from! + size!);
        page().push(...tableItems(measure, x, y, table.widths, table.head, rows, title, styles));
      });
      y += (left + (title === undefined ? 1 : 2)) * ROW_H;
      start += count;
    });
  };

  addNotes(alerts);
  if (alerts.length > 0) y += GAP;
  addTable();
  y += GAP;
  addNotes(lines);
  return pages.map((items) => [...items, ...foot.items]);
}

/** The pages of one screen in one mode; nothing without chains. */
export function cablingSheets(
  measure: Measure,
  plan: CablingPagePlan,
  images: ReadonlyMap<string, RenderedImage>,
): Sheet[] {
  const { state, mode } = plan;
  const name = state.screen.screenName || 'Untitled';
  const kind = mode === 'data' ? 'Data cabling' : 'Power cabling';
  const foot = mode === 'power' ? noticeBox(measure) : { items: [], height: 0 };

  return plan.sections.flatMap(({ section, drawings }) => {
    const part =
      section.unit === null ? kind : section.unit === 0 ? `${kind}, no port` : `${kind}, unit ${getUnitLetter(section.unit)}`;
    const alerts = alertNotes(state);
    const notes = [...(mode === 'data' ? dataNotes(plan, section) : powerNotes(plan, section)), ...warningNotes(state)];

    // The mark counts the lines of the pages that say so
    const count = (lead: string) => [...alerts, ...notes].filter((note) => note.lead === lead).length;
    const mark = checkMark(count('Error:'), count('Warning:'));
    const viewW = markWidth(measure, VIEW_MARK);
    const marks = [
      ...markItems(measure, VIEW_MARK),
      ...(mark ? markItems(measure, mark.text, mark.color, AREA.x + AREA.w - viewW - 8) : []),
    ];
    const reserved = viewW + (mark ? markWidth(measure, mark.text) + 8 : 0);
    // Every page says whose it is and from where it is seen
    const continued = [...titleItems(measure, name, part, reserved, true), ...marks];
    const header = [...continued, ...statItems(measure, mode === 'data' ? dataStats(plan, section) : powerStats(plan))];

    const found = drawings.map((d) => images.get(d.id));
    const shared = section.inline && found[0] ? { id: drawings[0]!.id, image: found[0] } : null;

    const own: PageItem[][] = section.inline
      ? []
      : drawings.map((drawing, i) => {
          const image = found[i];
          const lines = wrapNotes(measure, [
            ...(i === 0 ? alerts : []),
            ...partNote(plan.state.screen, drawing.window, i, drawings.length),
            drawingNote(plan, drawing),
            ...hiddenNotes([image]),
          ]);
          const floor = BOTTOM - (foot.height > 0 ? foot.height + GAP : 0) - lines.length * LINE;
          return [
            ...header,
            ...(image ? [pictureItem(drawing.id, image, TOP, floor - TOP - GAP).item] : []),
            ...noteItems(measure, floor, lines, LINE),
            ...foot.items,
          ];
        });

    const list = listPages(measure, {
      header,
      continued,
      picture: shared,
      // With pages of their own the drawings come first, and the errors with them
      alerts: section.inline ? alerts : [],
      table: mode === 'data' ? dataTable(plan, section) : powerTable(plan, section),
      notes: section.inline
        ? [...notes, drawingNote(plan, drawings[0]!), ...hiddenNotes(found)]
        : notes,
      foot,
      // The title names the screen
      caption: part,
    });
    return [...own, ...list].map((items): Sheet => ({ title: kind, items, framed: true }));
  });
}

/** Which part of the screen a drawing with a page of its own shows, by the numbers of the panels. */
function partNote(screen: PatternConfig, window: PanelWindow, index: number, count: number): Note[] {
  const whole = window.toCol - window.fromCol + 1 === screen.cols && window.toRow - window.fromRow + 1 === screen.rows;
  if (whole) return [];
  // The drawing is mirrored, the numbers of the panels are not
  const columns = [mirrorColumn(window.toCol, screen.cols), mirrorColumn(window.fromCol, screen.cols)];
  return [{
    lead: count > 1 ? `Part ${index + 1} of ${count}:` : 'Part:',
    text:
      `columns ${columns[0]} to ${columns[1]} of ${screen.cols}, rows ${window.fromRow} to ${window.toRow} of ` +
      `${screen.rows}. A dashed edge: the screen goes on there.`,
  }];
}
