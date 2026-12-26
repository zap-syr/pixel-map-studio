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
  getCablingId, getDrawingMarks, getPrintScene, getPrintSections, getSectionScale, groupMessages, PAGE_DRAWING_HEIGHT,
  PRINT_UNIT, type PrintMessage, type PrintSection,
} from '../../lib/cabling/print';
import { getScreenCablingState, type ScreenCablingState } from '../../lib/cabling/screenState';
import {
  ALL_NAMES_NEXT, formatCalculatedNote, formatCircuit, formatControllerName, formatDataAssumptions, formatDataCables,
  formatDrawingLegend, formatImbalance, formatInt, formatJumperLength, formatLimitAssumption, formatLooseElsewhere,
  formatMoreAlerts, formatNamesCut, formatNotCounted, formatScreenMessages, formatSpan,
  formatPanelAssumptions, formatPartOf, formatPowerCables, formatSupplyAssumptions, formatUnitCables,
  formatUnitLetters, formatUnverified, formatViewNote, getUnitLetter, NO_CONTROLLER_TEXT, NO_PORT_LIMIT_TEXT,
  NO_POWER_TEXT, PRINT_NOTICE, VOLTAGE_TEXT,
} from '../../lib/cabling/text';
import { formatKilowatts, formatLoadCell, type ViewMessage } from '../../lib/cabling/view';
import { formatCount } from '../../lib/names';
import { countActivePanels } from '../../lib/panels';
import { formatDecimal } from '../../lib/projectionLayout';
import type { RenderedImage } from '../../lib/renderImages';
import { getScreenMetrics } from '../../lib/screenLabels';
import { formatTotalWeight, type Units } from '../../lib/units';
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
/** A drawing is never smaller than this share of the size its labels were made for: they stay above 5 pt. */
const MIN_SHRINK = 0.8;
/** Lines of errors, loose panels and warnings on a first page; the rest of them follows on the next. */
const FIRST_ALERTS = 6;
/** Lines of the other notes under a drawing with a page of its own, and of the notice of power pages. */
const DRAWING_NOTES = 5;
/** About what a line of the notes holds. */
const CHARS_PER_LINE = 140;
const NOTICE_LINES = 3;
/** Between two drawings side by side. */
const PART_GAP = 16;
/** The height of a drawing that stands above a list of more than one page. */
const PICTURE_SPLIT = 200;
/** The two columns of the list. */
const TABLE_W = 378;
const TABLE_GAP = AREA.w - 2 * TABLE_W;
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
  /** How lengths and weights are printed; `unit` in this file is a data unit of the controller. */
  unitSystem: Units;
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
  unitSystem: Units,
): CablingPagePlan {
  const state = getScreenCablingState(screens, cabling, screen, mode);
  const layout = getStageLayout(screen, true);
  const units = mode === 'data' ? state.data.result.units.length : 1;
  // A page of its own keeps room for its notes, so that the drawing is not squeezed by them. No text can be measured
  // here, so the lines of the alerts are estimated by their length.
  const linesOf = (unit: number | undefined) =>
    groupMessages(state.messages.filter((m) => (unit === undefined ? !m.units : m.units?.includes(unit))))
      .reduce((sum, m) => sum + Math.ceil(m.text.length / CHARS_PER_LINE), 0);
  // A section says the errors that name its unit, one of them also those of the whole screen. The first one says
  // more than this counts where chains have no port: what has no room then goes on, rather than shrink all drawings
  const homes = [...new Set(state.messages.flatMap((m) => m.units ?? []))];
  const long = linesOf(undefined) + Math.max(0, ...homes.map(linesOf));
  const alerts = Math.min(FIRST_ALERTS, long + (state.unconnected.length > 0 ? 1 : 0));
  const notice = mode === 'power' ? NOTICE_LINES * NOTICE_LINE + 10 + GAP : 0;
  const room = BOTTOM - TOP - GAP - notice - (DRAWING_NOTES + alerts) * LINE;
  const pageHeight = Math.min(PAGE_DRAWING_HEIGHT, room / MIN_SHRINK);
  const sections = getPrintSections(layout, state, units, unitSystem, pageHeight).map((section, s) => ({
    section,
    drawings: section.windows.map((window, d): CablingDrawingJob => ({
      id: getImageId('cabling', `${getCablingId(screen.id, mode)}|${s}|${d}`),
      window,
      scene: getPrintScene(state, layout, section, window, unitSystem),
      layout,
      scale: getSectionScale(window, layout.cellHeight, section, pageHeight),
    })),
  }));
  return { state, cabling, mode, unitSystem, layout, sections };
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
  const [resolution, size] = getScreenMetrics(screen, plan.unitSystem) as [string, string, string];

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
      ...(loose > 0 ? [['Chains without a port', `${loose}`] as [string, string]] : []),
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

function powerStats({ state, unitSystem }: CablingPagePlan): [string, string][] {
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
    ['Weight of panels', totals.weightKg === null ? '-' : formatTotalWeight(totals.weightKg, unitSystem)],
  ];
}

/** The jumpers that cross removed panels, by length. */
function gapSentence(plan: CablingPagePlan, section: PrintSection): string {
  const { screen } = plan.state;
  const lengths = new Map<string, number>();
  for (const i of section.chains) {
    for (const jumper of findJumpers(plan.state.chains[i]!.panels, screen)) {
      if (!jumper.crossesGap) continue;
      const length = formatJumperLength(jumper.lengthMm, plan.unitSystem);
      lengths.set(length, (lengths.get(length) ?? 0) + 1);
    }
  }
  const total = [...lengths.values()].reduce((sum, n) => sum + n, 0);
  if (total === 0) return '';
  // The count first: `4' 11" x 3` would read as a size
  const listed = [...lengths].map(([length, n]) => (n === 1 ? length : `${n} x ${length}`)).join(', ');
  const cross = total === 1 ? '1 jumper crosses' : `${total} jumpers cross`;
  return ` ${cross} removed panels (${listed} between panel centers), so those cables must be longer.`;
}

/** What the marks of these drawings mean and from where they are seen. */
function drawingNote(plan: CablingPagePlan, section: PrintSection, drawings: readonly CablingDrawingJob[]): Note {
  const [first, ...rest] = drawings.map((d) => getDrawingMarks(d.scene, plan.layout));
  // One legend for all drawings of the page
  const marks = rest.reduce((all, next) => {
    for (const key of Object.keys(all) as (keyof typeof all)[]) all[key] ||= next[key];
    return all;
  }, first!);
  const phases = section.brief && plan.mode === 'power' && plan.state.chains.some((c) => c.label.includes(' '));
  const text = [
    section.bare ? `Ports of unit ${getUnitLetter(section.unit!)}.` : '',
    formatDrawingLegend(plan.mode, marks),
    phases ? 'The phases are in the list.' : '',
    formatViewNote(true),
  ];
  return { lead: 'Drawing:', text: text.filter(Boolean).join(' ') };
}

/** An error, the loose panels or a warning: what a first page says before the rest, and what it stands for. */
interface Alert extends Note, Pick<PrintMessage, 'count' | 'names' | 'body'> {
  kind: 'errors' | 'loose' | 'warnings';
}

/**
 * What must be read before a cable is plugged, in this order: errors, the panels that nothing feeds and warnings.
 * They stand on the first page of a section, under the drawing.
 */
function alertNotes(
  messages: ScreenCablingState['messages'],
  loose: Note | null,
  extra: readonly Note[],
): Alert[] {
  const grouped = groupMessages(messages);
  const errors = grouped
    .filter((m) => m.tone === 'error')
    .map(({ text, count, names, body }): Alert => ({
      lead: 'Error:', text, bold: true, count, names, body, kind: 'errors',
    }));
  const warnings = [
    ...grouped.filter((m) => m.tone !== 'error'),
    ...extra.map(({ text }) => ({ text, count: 1 })),
  ].map(({ text, count }): Alert => ({ lead: 'Warning:', text, count, kind: 'warnings' }));
  return [...errors, ...(loose ? [{ ...loose, bold: true, count: 1, kind: 'loose' as const }] : []), ...warnings];
}

/** The panels that nothing feeds, the first of them by name. */
function looseList(unconnected: readonly PanelKey[]): Note {
  const listed = unconnected.slice(0, MAX_LISTED_PANELS).join('  ');
  const more = unconnected.length - MAX_LISTED_PANELS;
  const text =
    `${formatCount(unconnected.length, 'panel')}, row,column: ${listed}${more > 0 ? ` and ${more} more` : ''}.`;
  return { lead: 'Not connected:', text };
}

/** About the screen as a whole: it names no unit, or the chains without a port. */
const isScreenWide = ({ units }: ViewMessage) => !units || units.includes(0);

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
    { lead: 'Panel:', text: `${formatPanelAssumptions(panel, plan.unitSystem)}${limited}` },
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

interface Picture {
  id: string;
  image: RenderedImage;
}

/** The size of a drawing as its labels were made for, or as large as the width of the page allows. */
function naturalSize({ width, height }: RenderedImage) {
  const k = Math.min(PRINT_UNIT, AREA.w / width);
  return { w: width * k, h: height * k };
}

const leastHeight = (image: RenderedImage) => naturalSize(image).h * MIN_SHRINK;

/**
 * Drawings side by side, centered from `y`: at their natural size, smaller if `maxHeight` asks, but not below the
 * least that keeps their labels readable. Only `limit`, the end of the page, can ask for that.
 */
function pictureItems(pictures: readonly Picture[], y: number, maxHeight: number, limit: number) {
  const sizes = pictures.map(({ image }) => naturalSize(image));
  const tallest = Math.max(0, ...sizes.map(({ h }) => h));
  const k = tallest > 0 ? Math.min(Math.max(MIN_SHRINK, Math.min(1, maxHeight / tallest)), limit / tallest) : 1;
  const width = sizes.reduce((sum, { w }) => sum + w * k, 0) + PART_GAP * (pictures.length - 1);
  let x = AREA.x + (AREA.w - width) / 2;
  const items = pictures.map(({ id }, i) => {
    const box = { x, y, w: sizes[i]!.w * k, h: sizes[i]!.h * k };
    x += box.w + PART_GAP;
    return { kind: 'image' as const, key: id, box };
  });
  return { items, height: tallest * k };
}

/** A grouped alert with as many of its names as one line takes. */
function cutNames(measure: Measure, alert: Alert): Alert {
  const { names, body } = alert;
  if (!names || wrapNotes(measure, [alert]).length === 1) return alert;
  for (let shown = names.length - 1; ; shown--) {
    const cut = { ...alert, text: `${formatNamesCut(names, shown)}: ${body}` };
    if (shown === 1 || wrapNotes(measure, [cut]).length === 1) return cut;
  }
}

/** How many errors and warnings alerts stand for, and whether loose panels are among them. */
function sumAlerts(alerts: readonly Alert[]) {
  const sum = (kind: Alert['kind']) => alerts.reduce((n, a) => n + (a.kind === kind ? a.count : 0), 0);
  return { errors: sum('errors'), warnings: sum('warnings'), loose: sum('loose') > 0 };
}

/** The lines of the alerts that a first page has room for, and all of them where that is not all. */
function fitAlerts(measure: Measure, alerts: readonly Alert[], room: number): { first: Note[]; all: Note[] } {
  const all = wrapNotes(measure, alerts);
  if (all.length <= Math.min(FIRST_ALERTS, Math.floor(room / LINE))) return { first: all, all: [] };
  const short = alerts.map((alert) => cutNames(measure, alert));
  // The first of them is read on the first page whatever the drawing takes
  const more = short.length > 1 || short[0] !== alerts[0];
  const least = short.length > 0 ? wrapNotes(measure, [short[0]!]).length + (more ? 1 : 0) : 0;
  const maxLines = Math.max(least, Math.min(FIRST_ALERTS, Math.floor(room / LINE)));
  if (all.length <= maxLines) return { first: all, all: [] };
  const first: Note[] = [];
  let shown = 0;
  for (const alert of short) {
    const lines = wrapNotes(measure, [alert]);
    // One line stays for what is said about the rest
    if (first.length + lines.length >= maxLines) break;
    first.push(...lines);
    shown++;
  }
  const hidden = alerts.slice(shown);
  first.push({ text: hidden.length > 0 ? formatMoreAlerts(sumAlerts(hidden), shown > 0) : ALL_NAMES_NEXT, bold: true });
  return { first, all };
}

/** All alerts on pages of their own, after a first page that could not hold them. */
function alertPages(measure: Measure, lines: readonly Note[], header: PageItem[], continued: PageItem[], foot: Foot) {
  const floor = BOTTOM - (foot.height > 0 ? foot.height + GAP : 0);
  const pages: PageItem[][] = [];
  for (let from = 0; from < lines.length; ) {
    const top = pages.length === 0 ? TOP : CONTINUED_TOP;
    const part = lines.slice(from, from + Math.floor((floor - top) / LINE));
    pages.push([...(pages.length === 0 ? header : continued), ...noteItems(measure, top, part, LINE), ...foot.items]);
    from += part.length;
  }
  return pages;
}

/** Height kept free at the bottom of every page, and what goes there. */
interface Foot {
  items: PageItem[];
  height: number;
}

interface ListInput {
  /** Of the first page, and of the ones that continue it. */
  header: PageItem[];
  continued: PageItem[];
  picture: Picture | null;
  /** Under the drawing, before the list. */
  alerts: readonly Alert[];
  /** What follows them and is never left out. */
  tail: readonly Note[];
  table: TableData;
  notes: Note[];
  foot: Foot;
  /** Whose table a continued one is. */
  caption: string;
}

/**
 * The page with the header, the drawing if it shares it, the alerts, the list and the notes. A list that fits on a
 * page is not split; what does not fit goes on to further pages. `rest` are all alerts where the first page holds
 * only some.
 */
function listPages(measure: Measure, input: ListInput): { pages: PageItem[][]; rest: Note[] } {
  const { header, continued, picture, table, foot, caption } = input;
  const floor = BOTTOM - (foot.height > 0 ? foot.height + GAP : 0);
  const lines = wrapNotes(measure, input.notes);
  const tableH = table.rows.length > 0 ? (Math.ceil(table.rows.length / 2) + 1) * ROW_H : 0;
  const least = picture ? leastHeight(picture.image) : 0;
  const fitted = fitAlerts(measure, input.alerts, floor - TOP - 2 * GAP - least - input.tail.length * LINE);
  const alerts = [...fitted.first, ...input.tail];
  const rest = fitted.all;
  const alertsH = alerts.length > 0 ? alerts.length * LINE + GAP : 0;

  // A list on pages of its own gives up the figures, which the drawings show, rather than be split or leave a page empty
  const roomy =
    !picture && alerts.length === 0 && tableH > floor - TOP && tableH <= floor - CONTINUED_TOP;
  const pages: PageItem[][] = [[...(roomy ? continued : header)]];
  let y = roomy ? CONTINUED_TOP : TOP;
  const newPage = () => {
    pages.push([...continued]);
    y = CONTINUED_TOP;
  };
  const page = () => pages[pages.length - 1]!;

  if (picture) {
    const room = floor - TOP - GAP - alertsH;
    const withList = room - tableH;
    const withAll = withList - GAP - lines.length * LINE;
    // A list that moves to the next page leaves this one to the drawing; a split one starts under it
    const moves = tableH <= floor - CONTINUED_TOP;
    const height = withAll >= least ? withAll : withList >= least ? withList : moves ? room : PICTURE_SPLIT;
    // The alerts stay under it on the first page, and one line of them whatever the drawing takes
    const drawn = pictureItems([picture], y, Math.min(height, room), floor - y - (alerts.length > 0 ? LINE : 0));
    page().push(...drawn.items);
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
    // A page holds rows side by side, under a header and, where the list is split, a caption
    const capacity = (top: number, captioned: boolean) =>
      Math.max(0, 2 * (Math.floor((floor - top) / ROW_H) - (captioned ? 2 : 1)));
    const total = table.rows.length;
    const whole = capacity(CONTINUED_TOP, false);
    // A list that a page can hold is never split: it moves there whole
    const chunks =
      total <= capacity(y, false) ? [total]
      : total <= whole ? [0, total]
      : splitRows(total, capacity(y, true), capacity(CONTINUED_TOP, true));
    // A list that goes on, or that is elsewhere, says so where it would start
    const where = rest.length > 0 ? 'a later page' : 'the next page';
    if (chunks[0] === 0 && y + LINE <= floor) addNotes([{ text: `The list is on ${where}.` }]);
    let start = 0;
    chunks.forEach((count, i) => {
      if (i > 0) newPage();
      if (count === 0) return;
      const left = Math.ceil(count / 2);
      const note = start > 0 ? 'continued' : count < total ? `continues on ${where}` : null;
      const title = note === null ? undefined : continuedCaption(measure, TABLE_W, caption, table.what, note);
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
  return { pages: pages.map((items) => [...items, ...foot.items]), rest };
}

/** Parts that fit beside each other share a page, so that a tall narrow one does not take a page alone. */
function sideBySide<Part extends { image: RenderedImage | undefined }>(parts: readonly Part[]): Part[][] {
  const groups: Part[][] = [];
  let width = 0;
  for (const part of parts) {
    const w = part.image ? naturalSize(part.image).w : AREA.w;
    const last = groups.at(-1);
    if (last && width + PART_GAP + w <= AREA.w) {
      last.push(part);
      width += PART_GAP + w;
    } else {
      groups.push([part]);
      width = w;
    }
  }
  return groups;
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

  const units = plan.sections.map(({ section }) => section.unit);
  // A message stands in the section of every unit it names, so that the sheets of one unit hold all about it. The
  // first section also says what concerns the whole screen, the others only that there is something
  const places = state.messages.map((message) => {
    const named = (message.units ?? []).flatMap((unit) => (units.includes(unit) ? [units.indexOf(unit)] : []));
    const shared = named.length === 0 || isScreenWide(message);
    return { message, at: shared ? [0, ...named] : named, shared };
  });
  // Panels that nothing feeds are listed with the chains without a port
  const looseAt = Math.max(0, units.indexOf(0));
  const loose = state.unconnected.length;

  return plan.sections.flatMap(({ section, drawings }, at) => {
    const part =
      section.unit === null ? kind : section.unit === 0 ? `${kind}, no port` : `${kind}, unit ${getUnitLetter(section.unit)}`;
    const said = mode === 'data' ? dataNotes(plan, section) : powerNotes(plan, section);
    const notes = said.filter((note) => note.lead !== 'Warning:');
    const alerts = alertNotes(
      places.filter((p) => p.at.includes(at)).map((p) => p.message),
      loose === 0 ? null
      : at === looseAt ? looseList(state.unconnected)
      : at === 0 ? { text: formatLooseElsewhere(loose) }
      : null,
      said.filter((note) => note.lead === 'Warning:'),
    );
    const elsewhere = places.filter((p) => p.shared && !p.at.includes(at)).length;
    const unlisted = at === looseAt ? 0 : loose;
    const tail: Note[] =
      at > 0 && elsewhere + unlisted > 0 ? [{ text: formatScreenMessages(elsewhere, unlisted), bold: true }] : [];

    // The mark counts what the app counts, however few lines the pages say it in
    const count = (lead: string) => alerts.reduce((sum, a) => sum + (a.lead === lead ? a.count : 0), 0);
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
    const picture = section.inline && found[0] ? { id: drawings[0]!.id, image: found[0] } : null;

    // With pages of their own the drawings come first, and the alerts with them
    const own: PageItem[][] = [];
    let rest: Note[] = [];
    const parts = section.inline ? [] : drawings.map((drawing, index) => ({ drawing, index, image: found[index] }));
    for (const group of sideBySide(parts)) {
      const pictures = group.flatMap(({ drawing, image }) => (image ? [{ id: drawing.id, image }] : []));
      const about = wrapNotes(measure, [
        ...partNotes(state.screen, group.map((p) => p.drawing.window), group[0]!.index, drawings.length),
        drawingNote(plan, section, group.map((p) => p.drawing)),
        ...hiddenNotes(group.map((p) => p.image)),
      ]);
      const floor = BOTTOM - (foot.height > 0 ? foot.height + GAP : 0);
      // Drawings side by side are told apart by their numbers
      const captioned = group.length > 1;
      const from = captioned ? TOP + LINE : TOP;
      const least = Math.max(0, ...pictures.map((p) => leastHeight(p.image)));
      const opening = own.length === 0;
      let first: Note[] = [];
      if (opening) {
        const room = floor - from - GAP - least - (about.length + tail.length) * LINE;
        const fitted = fitAlerts(measure, alerts, room);
        first = [...fitted.first, ...tail];
        rest = fitted.all;
      }
      // A drawing is never too small to read: what then has no room under it goes on the next page
      const fits = (lines: readonly Note[]) => least + GAP + lines.length * LINE <= floor - from;
      const full = [[...first, ...about], first].find(fits);
      // Never a mark without a line: where not even these have room, one line says how many there are, and the
      // drawing gives up a hair for it
      const short = alerts.length > 0 ? [{ text: formatMoreAlerts(sumAlerts(alerts), false), bold: true }] : tail;
      const lines = full ?? (opening ? short : []);
      const top = floor - lines.length * LINE;
      const drawn = pictureItems(pictures, from, top - from - (lines.length > 0 ? GAP : 0), top - from);
      own.push([
        ...header,
        ...(captioned ? drawn.items.flatMap(({ box }, i) => textItem(
          measure, box.x + box.w / 2, TOP + 8, `Part ${group[i]!.index + 1}`, NOTICE_SIZE,
          { bold: true, align: 'center' },
        )) : []),
        ...drawn.items,
        ...noteItems(measure, top, lines, LINE),
        ...foot.items,
      ]);
      // All alerts go on where only their number stands here
      const counted = !full && opening && first.length > 0;
      if (counted || lines.length < first.length + about.length) {
        const after = counted && alerts.length > 0 ? [...wrapNotes(measure, alerts), ...tail] : [];
        if (counted) rest = [];
        own.push(...alertPages(measure, [...after, ...about], continued, continued, foot));
      }
    }

    const list = listPages(measure, {
      header,
      continued,
      picture,
      alerts: section.inline ? alerts : [],
      tail: section.inline ? tail : [],
      table: mode === 'data' ? dataTable(plan, section) : powerTable(plan, section),
      notes: section.inline ? [...notes, drawingNote(plan, section, drawings), ...hiddenNotes(found)] : notes,
      foot,
      // The title names the screen
      caption: part,
    });
    const pages = [...own, ...list.pages];
    // What the first page could not hold follows right after it
    pages.splice(1, 0, ...alertPages(measure, [...rest, ...list.rest], header, continued, foot));
    return pages.map((items): Sheet => ({ title: kind, items, framed: true }));
  });
}

/** Which parts of the screen the drawings of a page of their own show, by the numbers of the panels. */
function partNotes(screen: PatternConfig, windows: readonly PanelWindow[], first: number, count: number): Note[] {
  const notes = windows.flatMap((window, i): Note[] => {
    const whole = window.toCol - window.fromCol + 1 === screen.cols && window.toRow - window.fromRow + 1 === screen.rows;
    if (whole) return [];
    // The drawing is mirrored, the numbers of the panels are not
    const columns = [mirrorColumn(window.toCol, screen.cols), mirrorColumn(window.fromCol, screen.cols)];
    return [{
      lead: count > 1 ? `Part ${first + i + 1} of ${count}:` : 'Part:',
      text:
        `${formatSpan('column', columns[0]!, columns[1]!, screen.cols)}, ` +
        `${formatSpan('row', window.fromRow, window.toRow, screen.rows)}.`,
    }];
  });
  const last = notes.at(-1);
  if (last) {
    const order = windows.length > 1 ? ' The parts stand from left to right.' : '';
    last.text += `${order} A dashed edge: the screen goes on there.`;
  }
  return notes;
}
