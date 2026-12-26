// Labels, summaries, reasons and warnings of the Cabling section, worded as on the approved boards. Pure.
import type { CablingMode, ControllerSetup, PanelPower, PortRef, RouteSettings, SupplySetup } from '../../types/cabling';
import { formatCount, joinList } from '../names';
import { formatDecimal } from '../projectionLayout';
import { isImbalanced, type Finding } from './checks';
import { CONTROLLER_FAMILIES, getDevice, type PortCapacity, type PortProblem } from './controllers';
import type { PanelPitch } from './grid';
import { toPercent, getLevel } from './load';
import { MAX_CIRCUIT_VOLTAGE, isLineToLine, type CircuitLimit, type CircuitLoad, type SupplyPart } from './power';
import { UNVERIFIED_TEXTS, type Unverified } from './unverified';

export const PLANNING_NOTICE =
  'Planning aid only. Results use the values entered in this project and are not checked against your ' +
  'installation. A qualified electrician must verify the supply, protection, earthing and cabling under local rules.';

export const PLANNING_SHORT = 'Planning aid only: a qualified electrician must verify';

/** On every printed power page. */
export const PRINT_NOTICE =
  'Planning aid only. Results use the panel and supply values entered in this project and are not checked ' +
  'against your installation. A qualified electrician must verify the supply, protection, earthing and cabling ' +
  'under local rules before power is connected. Switch distributors on in steps and check the breaker type and ' +
  'RCD: inrush and leakage are not calculated.';

export const NO_CONTROLLER_TEXT = 'Choose the controller of this project to route the data.';
export const NO_PORT_LIMIT_TEXT = 'Enter the pixels one port can carry.';
export const NO_POWER_TEXT = 'Enter the maximum power of one panel.';
export const PANEL_OVER_PORT_TEXT = 'One panel has more pixels than a port carries.';
export const PANEL_OVER_CIRCUIT_TEXT = 'One panel draws more than a circuit allows.';
export const VOLTAGE_TEXT =
  `Enter the voltage of one circuit, at most ${MAX_CIRCUIT_VOLTAGE} V. ` +
  'On a three phase supply that is usually the voltage between a line and neutral.';
/** Chains named in one warning before the rest is only counted. */
const MAX_NAMED = 8;

/** "C2 L1 is above 95% of the limit.", "P1, P2 and P3 are above 95% of the limit." */
export function formatNearLimit(names: readonly string[]): string {
  const listed =
    names.length > MAX_NAMED ? [...names.slice(0, MAX_NAMED), `${names.length - MAX_NAMED} more`] : names;
  return `${joinList(listed)} ${names.length === 1 ? 'is' : 'are'} above 95% of the limit.`;
}

/**
 * "and 12 more errors and 1 warning, see the next page." where a first page says only some of its alerts, and
 * without "and ... more" where it has room for none of them.
 */
export function formatMoreAlerts(
  { errors, warnings, loose }: { errors: number; warnings: number; loose: boolean },
  some: boolean,
): string {
  const more = some ? 'more ' : '';
  const parts = [
    ...(errors > 0 ? [formatCount(errors, `${more}error`)] : []),
    ...(warnings > 0 ? [formatCount(warnings, `${more}warning`)] : []),
    ...(loose ? ['the panels that are not connected'] : []),
  ];
  return `${some ? 'and ' : ''}${joinList(parts)}, see the next page.`;
}

const formatLoosePanels = (panels: number) =>
  `${formatCount(panels, 'panel')} ${panels === 1 ? 'is' : 'are'} not connected`;

/** On the pages of the first unit, where the panels that nothing feeds are listed further on. */
export const formatLooseElsewhere = (panels: number): string =>
  `${formatLoosePanels(panels)}, see the no port pages.`;

/** On the pages of a later unit: what is said about the screen as a whole stands with the first one. */
export function formatScreenMessages(messages: number, panels: number): string {
  const loose = panels > 0 ? ` and ${formatCount(panels, 'panel')} not connected` : '';
  const said =
    messages > 0 ? `${formatCount(messages, 'more message')} for the whole screen${loose}` : formatLoosePanels(panels);
  return `${said}, see the first page of this screen.`;
}

/** "C1, C4 to C9" from the names of chains, "A-P1, A-P2" keeping their prefixes. */
export function formatNameRanges(names: readonly string[]): string {
  const numbers = new Map<string, number[]>();
  for (const name of names) {
    const [, prefix, number] = /^(.*?)(\d+)$/.exec(name) ?? ['', name, ''];
    const list = numbers.get(prefix!);
    if (list) list.push(Number(number));
    else numbers.set(prefix!, [Number(number)]);
  }
  return [...numbers]
    .flatMap(([prefix, list]) =>
      getRuns([...list].sort((a, b) => a - b)).flatMap(([from, to]) => {
        if (to - from > 1) return [`${prefix}${from} to ${prefix}${to}`];
        return from === to ? [`${prefix}${from}`] : [`${prefix}${from}`, `${prefix}${to}`];
      }),
    )
    .join(', ');
}

/** "C1, C3, C5 and 12 more": the first `shown` of the names, for a line that has no room for all. */
export const formatNamesCut = (names: readonly string[], shown: number): string =>
  `${formatNameRanges(names.slice(0, shown))} and ${names.length - shown} more`;

/** Said where a first page names fewer chains than an error is about. */
export const ALL_NAMES_NEXT = 'All names are on the next page.';

/** "column 12 of 40", "columns 11 to 20 of 40". */
export const formatSpan = (what: 'column' | 'row', from: number, to: number, total: number): string =>
  `${from === to ? `${what} ${from}` : `${what}s ${from} to ${to}`} of ${total}`;

// What the errors of several chains have in common, said once after their names

const moveEach = (excess: number, to: string) => `Move ${formatCount(excess, 'panel')} from each to another ${to}.`;

export function formatGroupedPortOverload(
  limit: { portPx: number } | { maxPanels: number },
  excess: number,
  narrow = false,
): string {
  const over = 'portPx' in limit ? `${formatInt(limit.portPx)} px` : `${formatInt(limit.maxPanels)} panels`;
  const text = `more than a port's ${over}. ${moveEach(excess, 'port')}`;
  return narrow ? `${text} ${UNVERIFIED_TEXTS['narrow-load']}` : text;
}

export function formatGroupedCircuitOverload(
  { reason, excess, panels, maxPanels }: { reason: string; excess: number; panels: number; maxPanels: number | null },
): string {
  const over =
    reason === 'maker' && maxPanels !== null
      ? `${formatCount(panels, 'panel')} each, at most ${maxPanels} by the maker's figure.`
      : 'above the limit.';
  return `${over} ${moveEach(excess, 'circuit')}`;
}

/** "9,000,000": the same separators on every computer. */
export function formatInt(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A, B, ... Z, AA, AB, ... */
export function getUnitLetter(unit: number): string {
  let letters = '';
  for (let n = unit; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

/** "P1" or "B11"; with the unit letter ("A-P1") once the project has two units. */
export function formatPort(kind: 'P' | 'B', port: number, unit: number, unitCount: number): string {
  const label = `${kind}${port}`;
  return unitCount > 1 ? `${getUnitLetter(unit)}-${label}` : label;
}

export const formatCircuit = (circuit: number) => `C${circuit}`;

/** "P2: 12 panels, 442,368 px, 67%" */
export function formatChainChip(label: string, panels: number, px: number, percent: number): string {
  return `${label}: ${formatCount(panels, 'panel')}, ${formatInt(px)} px, ${percent}%`;
}

/** "18 of 20 ports", with backup "9 of 10 port pairs". */
export function formatPortsUsed(used: number, total: number, backup: boolean): string {
  return `${used} of ${total} ${backup ? 'port pairs' : 'ports'}`;
}

/** Ascending numbers as runs without holes: 1, 2, 3, 5 gives [1, 3] and [5, 5]. */
export function getRuns(numbers: readonly number[]): [number, number][] {
  const runs: [number, number][] = [];
  for (const n of numbers) {
    const last = runs.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs;
}

/** More runs than this are not listed one by one. */
const MAX_LISTED_RUNS = 3;

const listRuns = (runs: readonly [number, number][]) => runs.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');

/** "1-4, 9-12 of 40" for the numbers of some columns or rows, "14 of 40" when the runs are too many to list. */
export function formatPartOf(numbers: readonly number[], total: number): string {
  const runs = getRuns(numbers);
  return `${runs.length > MAX_LISTED_RUNS ? numbers.length : listRuns(runs)} of ${total}`;
}

/** "MAIN 1-4, 6-10" for a part of a screen's chains, the name alone when all are there. */
export function formatUnitScreens(
  screens: readonly { name: string; positions: readonly number[]; total: number }[],
): string {
  return screens
    .map(({ name, positions, total }) => {
      if (positions.length === total) return name;
      const runs = getRuns(positions);
      if (runs.length > MAX_LISTED_RUNS) return `${name} ${positions.length} of ${total}`;
      return `${name} ${listRuns(runs)}`;
    })
    .join(', ');
}

// ---------- Summaries of the collapsed settings ----------

/** "MX40 Pro, 60 Hz, 8 bit, backup" */
export function formatControllerSummary(setup: ControllerSetup): string {
  if (!setup.family) return '';
  const model = getDevice(setup)?.name ?? 'Custom';
  const parts = [model, `${formatDecimal(setup.frameRate)} Hz`, `${setup.bitDepth} bit`];
  if (setup.lowLatency) parts.push('low latency');
  if (setup.backup) parts.push('backup');
  return parts.join(', ');
}

/** "NovaStar MX40 Pro" */
export function formatControllerName(setup: ControllerSetup): string {
  const vendor = CONTROLLER_FAMILIES.find((f) => f.id === setup.family)?.vendor;
  const model = getDevice(setup)?.name ?? 'Custom';
  return vendor ? `${vendor} ${model}` : model;
}

/** "Columns, snake, bottom left" */
export function formatRouteSummary({ direction, pattern, corner }: RouteSettings): string {
  return [
    direction === 'columns' ? 'Columns' : 'Rows',
    pattern === 'snake' ? 'snake' : 'same direction',
    corner.replace('-', ' '),
  ].join(', ');
}

const PHASES_TEXT = { 1: 'single phase', 3: 'three phase' } as const;

/** "230 V, 16 A, 80%, three phase" */
export function formatSupplySummary({ voltage, breakerA, loadPercent, phases }: SupplySetup): string {
  return `${voltage} V, ${formatDecimal(breakerA)} A, ${formatDecimal(loadPercent)}%, ${PHASES_TEXT[phases]}`;
}

/** "ROE Ruby RB2.6F, 210 W max" */
export function formatPanelSummary({ preset, maxW }: PanelPower): string {
  if (maxW === null) return preset;
  const power = `${formatDecimal(maxW)} W max`;
  return preset ? `${preset}, ${power}` : power;
}

// ---------- Limits, reasons and warnings ----------

/** "Up to 13 panels, limited by breaker 16 A, 80%" */
export function formatLimit(limit: CircuitLimit, supply: SupplySetup): string {
  const upTo = `Up to ${formatCount(limit.panels, 'panel')}`;
  if (limit.by === 'maker') return `${upTo}, limited by the maker's figure`;
  if (limit.by === 'maker-chosen') return `${upTo}, the maker's figure`;
  return `${upTo}, limited by ${limit.by} ${formatDecimal(limit.ratingA)} A, ${formatDecimal(supply.loadPercent)}%`;
}

/** "170 W max. The breaker alone would allow 16." under a limit set by the maker. */
export function formatCalculatedNote(maxW: number, limit: CircuitLimit): string {
  return `${formatDecimal(maxW)} W max. The ${limit.part} alone would allow ${limit.calculated}.`;
}

export const formatUseMaker = (figure: number) => `Use the maker's figure, ${figure}`;

export function formatMakerChosen(
  w: { wattsPerPanel: number; amps: number; part: SupplyPart; ratingA: number; aboveRating: boolean; calculated: number },
  loadPercent: number,
  preset: string,
): string {
  const rating = `the ${formatDecimal(w.ratingA)} A ${w.part}`;
  const over = w.aboveRating ? rating : `${formatDecimal(loadPercent)}% of ${rating}`;
  const allows = `The calculation allows ${formatCount(w.calculated, 'panel')}${preset ? ` (${preset})` : ''}.`;
  return `At ${formatDecimal(w.wattsPerPanel)} W a panel the chain draws ${w.amps.toFixed(1)} A, above ${over}. ${allows}`;
}

/** "Breaker 32 A is above the connector rating, 16 A." */
export function formatBreakerAbove(breakerA: number, part: SupplyPart, ratingA: number): string {
  return `Breaker ${formatDecimal(breakerA)} A is above the ${part} rating, ${formatDecimal(ratingA)} A.`;
}

export function formatPortOverload(port: string, portPx: number, excess: number, narrow = false): string {
  const text = `${port} carries more than a port's ${formatInt(portPx)} px. Move ${formatCount(excess, 'panel')} to another port.`;
  return narrow ? `${text} ${UNVERIFIED_TEXTS['narrow-load']}` : text;
}

/** Brompton's limit of panels on a port; not on the boards. */
export function formatPanelCountOverload(port: string, maxPanels: number, excess: number): string {
  return `${port} has more than a port's ${formatInt(maxPanels)} panels. Move ${formatCount(excess, 'panel')} to another port.`;
}

/** How full a circuit is: "91%", or "14 of at most 13" over a maker's figure, where the percent says nothing. */
export function formatCircuitFill(load: Pick<CircuitLoad, 'reason' | 'panels' | 'maxPanels' | 'percent'>): string {
  return load.reason === 'maker' ? `${load.panels} of at most ${load.maxPanels}` : `${load.percent}%`;
}

/** A circuit over its limit; not on the boards. */
export function formatCircuitOverload(
  circuit: string,
  finding: { reason: string; excess: number; panels: number; maxPanels: number | null },
): string {
  const { reason, excess, panels, maxPanels } = finding;
  const over =
    reason === 'maker' && maxPanels !== null
      ? `${circuit} has ${formatCount(panels, 'panel')} of at most ${maxPanels}, the maker's figure.`
      : `${circuit} is above the limit.`;
  return `${over} Move ${formatCount(excess, 'panel')} to another circuit.`;
}

/**
 * "MAIN needs 40 ports, units A and B give 20 with backup. 200 panels are in chains without a port." When other
 * screens hold ports the number left for this one is named, and when the pixels run out, the limit of a unit.
 */
export function formatNoPorts(
  screenName: string,
  finding: {
    reason: 'ports' | 'pixels';
    needed: number;
    available: number;
    shared: boolean;
    totalPx: number | null;
    units: number;
    panels: number;
  },
  backup: boolean,
): string {
  const { reason, needed, available, shared, totalPx, units, panels } = finding;
  const letters = formatUnitLetters(Array.from({ length: units }, (_, i) => i + 1));
  const one = units === 1;
  const who = one ? 'unit A' : `units ${letters}`;
  const needs = `${screenName} needs ${formatCount(needed, 'port')}`;
  const loose = `${formatCount(panels, 'panel')} ${panels === 1 ? 'is' : 'are'} in chains without a port.`;
  if (reason === 'pixels') {
    const Who = who[0]!.toUpperCase() + who.slice(1);
    return (
      `${needs}. ${Who} ${one ? 'has' : 'have'} ports left but not the pixels: ` +
      `one unit carries ${formatInt(totalPx ?? 0)} px. ${loose}`
    );
  }
  const spare = backup ? ' with backup' : '';
  if (shared) return `${needs}, ${who} ${one ? 'has' : 'have'} ${available} left for it${spare}. ${loose}`;
  return `${needs}, ${who} ${one ? 'gives' : 'give'} ${available}${spare}. ${loose}`;
}

/** A port as a plan or a refused move names it, "B-P15" or "B11" for a backup port. */
function formatPlannedPort(port: PortRef, problem: PortProblem, units: number): string {
  return formatPort(problem === 'backup' ? 'B' : 'P', port.port, port.unit, Math.max(units, port.unit));
}

/** Why a chain cannot use a port: "There is no unit B." */
export function formatPortProblem(port: PortRef, problem: PortProblem, units: number): string {
  const label = formatPlannedPort(port, problem, units);
  switch (problem) {
    case 'no-unit':
      return `There is no unit ${getUnitLetter(port.unit)}.`;
    case 'backup':
      return `${label} is a backup port.`;
    case 'out-of-range':
      return `${label} is not a port of this controller.`;
    case 'taken':
      return `${label} is held by another chain.`;
  }
}

/** A plan that no longer matches the ports. The cables are plugged by these numbers, so both are named. */
export function formatPortChanged(finding: {
  stored: PortRef; port: PortRef | null; problem: PortProblem; units: number;
}): string {
  const { stored, port, problem, units } = finding;
  const planned = formatPlannedPort(stored, problem, units);
  const why = formatPortProblem(stored, problem, units);
  const now = port
    ? `The chain is now on ${formatPort('P', port.port, port.unit, units)}.`
    : 'The chain has no port.';
  return `The plan has this chain on ${planned}. ${why} ${now}`;
}

/** "Units A to Y are above 95% of the limit.", one warning for all of them. */
export const formatUnitsNearLimit = (units: readonly number[]): string =>
  units.length === 1
    ? formatNearLimit([`Unit ${getUnitLetter(units[0]!)}`])
    : `Units ${formatUnitLetters(units)} are above 95% of the limit.`;

/** "A and B"; many units by their first and last, "A to CV". */
export function formatUnitLetters(units: readonly number[]): string {
  const runs = getRuns(units);
  if (units.length <= 4) return joinList(units.map(getUnitLetter));
  return joinList(
    runs.map(([a, b]) => (a === b ? getUnitLetter(a) : `${getUnitLetter(a)} to ${getUnitLetter(b)}`)),
  );
}

/** How many of them are named one by one. */
const MAX_LISTED_PORTS = 6;

/** The same for several chains at once. */
export function formatPortsChanged(
  findings: readonly { stored: PortRef; port: PortRef | null; problem: PortProblem; units: number }[],
): string {
  const moves = findings.slice(0, MAX_LISTED_PORTS).map(({ stored, port, problem, units }) => {
    const planned = formatPlannedPort(stored, problem, units);
    return `${planned} ${port ? `is now on ${formatPort('P', port.port, port.unit, units)}` : 'has no port'}`;
  });
  const more = findings.length - moves.length;
  if (more > 0) moves.push(`${more} more`);
  return `${findings.length} chains cannot use the ports of the plan: ${joinList(moves)}.`;
}

export function formatStartUnit(
  finding: {
    startUnit: number; problem: 'no-unit' | 'full'; unit: number | null; partly: boolean; rest?: readonly number[];
  },
): string {
  const chosen = getUnitLetter(finding.startUnit);
  if (finding.problem === 'no-unit') return `The start unit of this screen, unit ${chosen}, is not in the project.`;
  const other = finding.unit === null ? null : `unit ${getUnitLetter(finding.unit)}`;
  if (finding.partly) {
    const rest = finding.rest ? `units ${formatUnitLetters(finding.rest)}` : other;
    return `Unit ${chosen} has no room for all of this screen${rest ? `, the rest is on ${rest}` : ''}.`;
  }
  return `Unit ${chosen} has no room for this screen${other ? `, it starts on ${other}` : ''}.`;
}

/** Why `moveScreenToUnit` moved nothing. */
export function formatScreenMove(
  move: { problem: 'no-unit' | 'ports' | 'pixels'; needed: number; free: number },
  unit: number,
): string {
  const name = `unit ${getUnitLetter(unit)}`;
  if (move.problem === 'no-unit') return `There is no ${name}.`;
  if (move.problem === 'pixels') return `Unit ${getUnitLetter(unit)} does not have the pixels left for this screen.`;
  return `This screen needs ${formatCount(move.needed, 'port')} on ${name}, ${move.free} ${move.free === 1 ? 'is' : 'are'} free.`;
}

/** "12,533,760 px of 9,000,000 px. Move 6 chains to another unit. Unit A then carries 8,773,632 px (97%, amber)." */
export function formatUnitOverload(finding: {
  unit: number; px: number; totalPx: number; chainsToMove: number; pxAfterMove: number;
}): string {
  const { unit, px, totalPx, chainsToMove, pxAfterMove } = finding;
  // Amber: nothing has to move yet
  if (chainsToMove === 0) return formatNearLimit([`Unit ${getUnitLetter(unit)}`]);
  const ratio = pxAfterMove / totalPx;
  const amber = getLevel(ratio) === 'near' ? ', amber' : '';
  return (
    `${formatInt(px)} px of ${formatInt(totalPx)} px. Move ${formatCount(chainsToMove, 'chain')} to another unit. ` +
    `Unit ${getUnitLetter(unit)} then carries ${formatInt(pxAfterMove)} px (${toPercent(ratio)}%${amber}).`
  );
}

/** The chips of the status bar are short, so that a narrow bar keeps their text. */
export const formatUnconnected = (panels: number) => `${panels} not connected`;

export const formatGapJumpers = (count: number) => formatCount(count, 'jumper');

// The captions under the stage; `short` is for the one line of a low stage. A zoom hint follows the pills in one
// sentence there, so its short text starts in lower case
export interface Caption {
  full: string;
  short: string;
}

export const DATA_PILLS_CAPTION: Caption = {
  full: 'Filled pill: main port, start of the chain.',
  short: 'Pill: start',
};
export const BACKUP_PILLS_CAPTION: Caption = {
  full: 'Filled pill: main port, start of the chain. Outlined box: backup port, end of the chain.',
  short: 'Pill: start, box: backup end',
};
export const POWER_PILLS_CAPTION: Caption = {
  full: 'Filled pill: mains lead into the first panel, circuit and phase. Square: last panel of the circuit.',
  short: 'Pill: mains lead in, square: last panel',
};
export const ZOOM_FOR_PORTS_CAPTION: Caption = {
  full: 'Zoom in to read port labels.',
  short: 'zoom in for port labels',
};
export const ZOOM_FOR_CIRCUITS_CAPTION: Caption = {
  full: 'Zoom in to read circuit labels.',
  short: 'zoom in for circuit labels',
};
export const GAPS_CAPTION: Caption = {
  full:
    'Dashed: the jumper crosses removed panels. The figure is the distance between panel centers, ' +
    'the cable must be longer.',
  short: 'Dashed: over a gap',
};
export const GAPS_ZOOM_CAPTION: Caption = {
  full: 'Dashed: the jumper crosses removed panels. Zoom in to read the jumper lengths.',
  short: 'Dashed: over a gap, zoom in for lengths',
};
export const EDGE_NUMBERS_CAPTION: Caption = {
  full: 'Cells under 40 px show column and row numbers on the edges instead of panel labels.',
  short: 'Edges: column and row numbers',
};
export const UNIT_LINES_CAPTION: Caption = {
  full: 'Dashed lines: from one unit to the next.',
  short: 'Dashed lines: next unit',
};
export const REAR_NUMBERS_CAPTION: Caption = {
  full: 'Panel numbers stay the same as on the test pattern: 1,1 is now at the top right.',
  short: 'Rear: 1,1 is top right',
};

export const formatErrorCount = (count: number) => formatCount(count, 'error');

export function formatDuplicate(panels: number): string {
  return `${formatCount(panels, 'panel')} ${panels === 1 ? 'is' : 'are'} in two chains.`;
}

export function formatRemovedPanels(panels: number): string {
  return `${formatCount(panels, 'removed panel')} ${panels === 1 ? 'is' : 'are'} still in a chain.`;
}

/** Screens whose panels the loads of the project do not all include. */
export const formatNotCounted = (names: readonly string[]): string => `Not all panels of ${joinList(names)} are counted.`;

/** "1.5 m", the distance between the panel centers. */
export function formatJumperLength(lengthMm: number): string {
  return `${formatDecimal(lengthMm / 1000)} m`;
}

/** "imbalance 43%, over 15%" */
export function formatImbalance(imbalance: number, max: number): string {
  const text = `imbalance ${Math.round(imbalance * 100)}%`;
  return isImbalanced(imbalance) ? `${text}, over ${Math.round(max * 100)}%` : text;
}

/** "P2 took 2 panels from P3 and 1 panel from P4."; many chains by their number. */
export function formatTaken(port: string, takes: readonly { count: number; from: string }[]): string {
  if (takes.length > 3) {
    const total = takes.reduce((sum, take) => sum + take.count, 0);
    return `${port} took ${formatCount(total, 'panel')} from ${takes.length} chains.`;
  }
  return `${port} took ${joinList(takes.map(({ count, from }) => `${formatCount(count, 'panel')} from ${from}`))}.`;
}

// ---------- Printed pages ----------

/** What the marks of a printed drawing mean, in words that need no colors: only for the marks that are on it. */
export function formatDrawingLegend(
  mode: CablingMode,
  shown: {
    /** Some chain or circuit; without one only the panels are explained. */
    chains: boolean;
    /** Data chains with a backup port at their end. */
    backup: boolean;
    gaps: boolean;
    unconnected: boolean;
    elsewhere: boolean;
    /** Chains without a port. */
    loose: boolean;
    over: boolean;
  },
): string {
  const marks =
    mode === 'power'
      ? 'Dot or filled label: first panel of a circuit, where the mains lead goes in. Square: its last panel. ' +
        'Solid line: odd circuit, dashed: even.'
      : `Dot or filled label: first panel of a chain, fed by the main port. Square: its last panel${
          shown.backup ? ', to the backup port (outlined label)' : ''
        }. Solid line: odd port, dashed: even.`;
  return [
    ...(shown.chains ? [marks, 'Arrows show the direction.'] : []),
    ...(shown.loose ? ['# and long dashes: a chain without a port.'] : []),
    ...(shown.over ? ['OVER: above the limit.'] : []),
    ...(shown.gaps ? ['Dotted: over removed panels.'] : []),
    ...(shown.unconnected ? ['Gray dashed panels: not connected.'] : []),
    ...(shown.elsewhere ? ['Gray panels: listed on another page.'] : []),
  ].join(' ');
}

/** From which side a printed drawing is seen and where its numbering starts there. */
export function formatViewNote(rear: boolean): string {
  const [side, corner] = rear ? ['from behind the screen', 'right'] : ['from the front, as the audience does', 'left'];
  return `Seen ${side}. Panel numbers are those of the test pattern, so row 1, column 1 is at the top ${corner}.`;
}

function formatDataRuns(jumpers: string, chains: number, backup: boolean): string {
  const main = `${chains} ${chains === 1 ? 'run to a main port' : 'runs to main ports'}`;
  const spare = `${chains} ${chains === 1 ? 'run to a backup port' : 'runs to backup ports'}`;
  return `${jumpers}, ${main}${backup ? `, ${spare}` : ''}.`;
}

/** Cables of a screen's data page. */
export function formatDataCables(
  count: { jumpers: number; chains: number },
  backup: boolean,
  pitch: PanelPitch,
): string {
  const { physicalWidthMm: w, physicalHeightMm: h } = pitch;
  const size = w === h ? `${w} mm` : `${w} x ${h} mm`;
  const jumpers = `${formatCount(count.jumpers, 'jumper')} from panel to panel (${size} panel pitch)`;
  return `${formatDataRuns(jumpers, count.chains, backup)} The lengths of the runs are not calculated.`;
}

/** Cables of one unit's page. */
export function formatUnitCables(count: { jumpers: number; chains: number }, backup: boolean): string {
  return formatDataRuns(formatCount(count.jumpers, 'jumper'), count.chains, backup);
}

/** "9 mains leads, 99 power jumpers." */
export function formatPowerCables(count: { jumpers: number; chains: number }): string {
  return `${formatCount(count.chains, 'mains lead')}, ${formatCount(count.jumpers, 'power jumper')}.`;
}

/** "659,722 px per port at 60 Hz, 8 bit (NovaStar MX40 Pro). A port's load counts its panels only." */
export function formatDataAssumptions(setup: ControllerSetup, capacity: PortCapacity): string {
  const signal = `${formatDecimal(setup.frameRate)} Hz, ${setup.bitDepth} bit${setup.lowLatency ? ', low latency' : ''}`;
  const counts = capacity.countsRectangle ? 'the rectangle around its chain' : 'its panels only';
  const own = capacity.ownLimit ? ', your own figure,' : '';
  return (
    `${formatInt(capacity.portPx)} px per port${own} at ${signal} (${formatControllerName(setup)}). ` +
    `A port's load counts ${counts}.`
  );
}

export const formatUnverified = (flags: readonly Unverified[]) => flags.map((flag) => UNVERIFIED_TEXTS[flag]);

/** Everything a data page states about where its figures come from. */
export function formatDataAssumptionLines(
  setup: ControllerSetup,
  data: { capacity: PortCapacity | null; unverified: readonly Unverified[] },
): string[] {
  return data.capacity ? [formatDataAssumptions(setup, data.capacity), ...formatUnverified(data.unverified)] : [];
}

/**
 * "230 V line to neutral, three phase, breaker 16 A, cable 20 A, connector 16 A, load up to 80%,
 * power factor 0.95."
 */
export function formatSupplyAssumptions(supply: SupplySetup, panel: PanelPower): string {
  const between = isLineToLine(supply) ? ' line to line' : supply.phases === 3 && supply.voltage >= 220 ? ' line to neutral' : '';
  return (
    `${supply.voltage} V${between}, ${PHASES_TEXT[supply.phases]}, breaker ${formatDecimal(supply.breakerA)} A, ` +
    `cable ${formatDecimal(supply.cableA)} A, connector ${formatDecimal(panel.connectorA)} A, ` +
    `load up to ${formatDecimal(supply.loadPercent)}%, power factor ${formatDecimal(panel.powerFactor)}.`
  );
}

/** "ROE Ruby RB2.6F, 210 W max, 105 W average, 8.1 kg (ROE brochure, Sep 2025)." */
export function formatPanelAssumptions(panel: PanelPower): string {
  const parts = [formatPanelSummary(panel)];
  if (panel.avgW !== null) parts.push(`${formatDecimal(panel.avgW)} W average`);
  if (panel.weightKg !== null) parts.push(`${formatDecimal(panel.weightKg)} kg`);
  const source = panel.source ? ` (${panel.source})` : '';
  return `${parts.filter(Boolean).join(', ')}${source}.`;
}

/** "13 panels per circuit, set by the breaker." */
export function formatLimitAssumption(limit: CircuitLimit): string {
  const by = limit.by === 'maker' || limit.by === 'maker-chosen' ? "maker's figure" : limit.by;
  return `${formatCount(limit.panels, 'panel')} per circuit, set by the ${by}.`;
}

/** Everything a power page states, with the warning about the maker's figure when the plan leans on it. */
export function formatPowerAssumptionLines(
  supply: SupplySetup,
  panel: PanelPower,
  limit: CircuitLimit | null,
  findings: readonly Finding[],
): string[] {
  if (!limit) return [];
  const warnings = findings.flatMap((finding) =>
    finding.kind === 'maker-chosen' ? [formatMakerChosen(finding, supply.loadPercent, panel.preset)] : [],
  );
  return [
    formatSupplyAssumptions(supply, panel),
    formatPanelAssumptions(panel),
    formatLimitAssumption(limit),
    ...warnings,
    ...formatUnverified(limit.unverified),
  ];
}
