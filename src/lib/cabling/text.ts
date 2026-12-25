// Labels, summaries, reasons and warnings of the Cabling section, worded as on the approved boards. Pure.
import type { ControllerSetup, PanelPower, RouteSettings, SupplySetup } from '../../types/cabling';
import { formatCount, joinList } from '../names';
import { formatDecimal } from '../projectionLayout';
import { CONTROLLER_FAMILIES, getDevice, type PortCapacity } from './controllers';
import type { PanelPitch } from './grid';
import { toPercent, getLevel } from './load';
import type { CircuitLimit, SupplyPart } from './power';

export const PLANNING_NOTICE =
  'Planning aid only. Results use the values entered in this project and are not checked against your ' +
  'installation. A qualified electrician must verify the supply, protection, earthing and cabling under local rules.';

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
export const NEAR_LIMIT_TEXT = 'Above 95% of the limit.';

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

/** "MAIN 1-10" for a part of a screen's chains, the name alone when all are there. */
export function formatUnitScreens(
  screens: readonly { name: string; first: number; last: number; count: number; total: number }[],
): string {
  return screens
    .map(({ name, first, last, count, total }) => {
      if (count === total) return name;
      return first === last ? `${name} ${first}` : `${name} ${first}-${last}`;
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

export function formatPortOverload(port: string, portPx: number, excess: number): string {
  return `${port} carries more than a port's ${formatInt(portPx)} px. Move ${formatCount(excess, 'panel')} to another port.`;
}

/** Brompton's limit of panels on a port; not on the boards. */
export function formatPanelCountOverload(port: string, maxPanels: number, excess: number): string {
  return `${port} has more than a port's ${formatInt(maxPanels)} panels. Move ${formatCount(excess, 'panel')} to another port.`;
}

/** A circuit over its limit; not on the boards. */
export function formatCircuitOverload(circuit: string, excess: number): string {
  return `${circuit} is above the limit. Move ${formatCount(excess, 'panel')} to another circuit.`;
}

/** "MAIN needs 40 ports, units A and B give 20 with backup. 200 panels are not connected." */
export function formatNoPorts(
  screenName: string,
  finding: { needed: number; available: number; units: number; panels: number },
  backup: boolean,
): string {
  const letters = Array.from({ length: finding.units }, (_, i) => getUnitLetter(i + 1));
  const give = finding.units === 1 ? 'unit A gives' : `units ${joinList(letters)} give`;
  return (
    `${screenName} needs ${formatCount(finding.needed, 'port')}, ${give} ${finding.available}` +
    `${backup ? ' with backup' : ''}. ${formatUnconnected(finding.panels)}.`
  );
}

/** "12,533,760 px of 9,000,000 px. Move 6 chains to another unit. Unit A then carries 8,773,632 px (97%, amber)." */
export function formatUnitOverload(finding: {
  unit: number; px: number; totalPx: number; chainsToMove: number; pxAfterMove: number;
}): string {
  const { unit, px, totalPx, chainsToMove, pxAfterMove } = finding;
  // Amber: nothing has to move yet
  if (chainsToMove === 0) return NEAR_LIMIT_TEXT;
  const ratio = pxAfterMove / totalPx;
  const amber = getLevel(ratio) === 'near' ? ', amber' : '';
  return (
    `${formatInt(px)} px of ${formatInt(totalPx)} px. Move ${formatCount(chainsToMove, 'chain')} to another unit. ` +
    `Unit ${getUnitLetter(unit)} then carries ${formatInt(pxAfterMove)} px (${toPercent(ratio)}%${amber}).`
  );
}

export function formatUnconnected(panels: number): string {
  return `${formatCount(panels, 'panel')} ${panels === 1 ? 'is' : 'are'} not connected`;
}

export function formatGapJumpers(count: number): string {
  return `${formatCount(count, 'jumper')} ${count === 1 ? 'crosses' : 'cross'} a gap`;
}

export const formatErrorCount = (count: number) => formatCount(count, 'error');

/** "1.5 m", the distance between the panel centers. */
export function formatJumperLength(lengthMm: number): string {
  return `${formatDecimal(lengthMm / 1000)} m`;
}

/** "imbalance 43%, over 15%" */
export function formatImbalance(imbalance: number, max: number): string {
  const text = `imbalance ${Math.round(imbalance * 100)}%`;
  return imbalance > max ? `${text}, over ${Math.round(max * 100)}%` : text;
}

/** "P2 took 2 panels from P3." */
export function formatTaken(port: string, count: number, from: string): string {
  return `${port} took ${formatCount(count, 'panel')} from ${from}.`;
}

// ---------- Printed pages ----------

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
  return (
    `${formatInt(capacity.portPx)} px per port at ${signal} (${formatControllerName(setup)}). ` +
    `A port's load counts ${counts}.`
  );
}

/** "230 V, three phase, breaker 16 A, cable 20 A, connector 16 A, load up to 80%, power factor 0.95." */
export function formatSupplyAssumptions(supply: SupplySetup, panel: PanelPower): string {
  return (
    `${supply.voltage} V, ${PHASES_TEXT[supply.phases]}, breaker ${formatDecimal(supply.breakerA)} A, ` +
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
