// From the computed cabling to what the stage and the sidebar show of one screen. Pure.
import type { StatusMetric } from '../../types/app';
import type { PanelKey, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { formatCount } from '../names';
import { formatDecimal } from '../projectionLayout';
import { formatTotalWeight, type Units } from '../units';
import { isError, type Finding } from './checks';
import type { DataCabling, DataScreenResult } from './data';
import type { LoadLevel } from './load';
import { getPhaseNames, type CircuitLoad, type PowerResult } from './power';
import {
  NO_CONTROLLER_TEXT, NO_PORT_LIMIT_TEXT, NO_POWER_TEXT, PANEL_OVER_CIRCUIT_TEXT, PANEL_OVER_PORT_TEXT, VOLTAGE_TEXT,
  formatBreakerAbove, formatChainChip, formatCircuit, formatCircuitFill, formatCircuitOverload, formatDuplicate,
  formatErrorCount, formatGapJumpers, formatMakerChosen, formatNearLimit, formatNoPorts, formatPanelCountOverload,
  formatPort, formatPortChanged, formatPortOverload, formatPortsChanged, formatRemovedPanels, formatStartUnit,
  formatUnconnected, formatUnitOverload, formatPortsUsed, formatGroupedCircuitOverload,
  formatGroupedPortOverload, formatUnitsNearLimit,
} from './text';

/** What decides how the phase of a circuit is named. */
type SupplyLines = Pick<SupplySetup, 'phases' | 'voltage'>;

export interface StageChain {
  panels: PanelKey[];
  label: string;           // "P1", "A-P1", "C1 L1", "C1 L1-L2"
  endLabel: string | null; // The backup port, "B11"
  endMark: boolean;        // A square at the last panel of a circuit
  level: LoadLevel;
  color: number;           // By port or circuit number, so a chain keeps it when another one goes
  unit?: number;           // Unit of the data port, once the project has two
  loose?: boolean;         // A data chain that has no port
}

export function getDataChains(result: DataScreenResult, units: number): StageChain[] {
  return result.chains.map(({ panels, port, backup, load }, i) => ({
    panels,
    // A chain without a port still needs a name to be spoken of
    label: port ? formatPort('P', port.port, port.unit, units) : `#${i + 1}`,
    endLabel: port && backup !== null ? formatPort('B', backup, port.unit, units) : null,
    endMark: false,
    level: load?.level ?? 'ok',
    color: port ? port.port - 1 : i,
    ...(port && units > 1 ? { unit: port.unit } : {}),
    ...(port ? {} : { loose: true }),
  }));
}

export function getPowerChains(result: PowerResult, supply: SupplyLines): StageChain[] {
  const names = getPhaseNames(supply);
  return result.chains.map(({ panels, circuit, phase, load }) => ({
    panels,
    // "C1 L1", between two lines "C1 L1-L2"
    label: phase === null ? formatCircuit(circuit) : `${formatCircuit(circuit)} ${names[phase]}`,
    endLabel: null,
    endMark: true,
    level: load?.level ?? 'ok',
    color: circuit - 1,
  }));
}

/** The line above the stage for the picked chain: "P2: 12 panels, 442,368 px, 67%". */
export function getDataChip(result: DataScreenResult, chain: number, units: number): string {
  const found = result.chains[chain];
  if (!found) return '';
  const { label } = getDataChains(result, units)[chain]!;
  return found.load
    ? formatChainChip(label, found.panels.length, found.load.px, found.load.percent)
    : `${label}: ${formatCount(found.panels.length, 'panel')}`;
}

export function getPowerChip(result: PowerResult, chain: number, supply: SupplyLines): string {
  const found = result.chains[chain];
  if (!found) return '';
  const { label } = getPowerChains(result, supply)[chain]!;
  const panels = formatCount(found.panels.length, 'panel');
  const { load } = found;
  return load ? `${label}: ${panels}, ${load.amps.toFixed(1)} A, ${formatCircuitFill(load)}` : `${label}: ${panels}`;
}

// ---------- Messages ----------

/** What a message offers to do about it. */
export type MessageAction = 'add-units' | 'backup-off' | 'accept-ports';

export interface ViewMessage {
  id: string;
  tone: 'error' | 'warn';
  text: string;
  actions: MessageAction[];
  /** The units that would take all chains, with `add-units`. */
  addUnits?: number;
  /** An error of one chain, so that paper can say it once for all chains that share it. */
  group?: { name: string; body: string };
  /**
   * The units whose chains or ports it names, 0 for chains without a port, so that paper can print it with each of
   * them. Only once the project has two units; none for one about the whole screen.
   */
  units?: number[];
}

const message = (finding: Finding, id: string, text: string, actions: MessageAction[] = []): ViewMessage => ({
  id,
  tone: isError(finding) ? 'error' : 'warn',
  text,
  actions,
});

/**
 * One warning for all chains close to their limit, naming them, where the first one stood; null for the others.
 */
function nearLimit(
  findings: readonly Finding[],
  finding: Finding,
  id: string,
  chains: readonly StageChain[],
): ViewMessage | null {
  const near = findings.flatMap((other) => (other.kind === 'overload' && other.level !== 'over' ? [other] : []));
  return near[0] === finding ? message(finding, id, formatNearLimit(near.map((f) => chains[f.chain]!.label))) : null;
}

/** The same sentence once. */
function unique(messages: (ViewMessage | null)[]): ViewMessage[] {
  const seen = new Set<string>();
  return messages.filter((m): m is ViewMessage => {
    if (!m || seen.has(m.text)) return false;
    seen.add(m.text);
    return true;
  });
}

const plain = (id: string, text: string): ViewMessage => ({ id, tone: 'error', text, actions: [] });

/** The units whose chains or ports the message of a finding names, 0 for chains without a port. */
function getNamedUnits(finding: Finding, findings: readonly Finding[], chains: DataScreenResult['chains']): number[] {
  const unitOf = (chain: number) => chains[chain]!.port?.unit ?? 0;
  switch (finding.kind) {
    case 'overload':
      // The warning about chains near their limit names them all
      return finding.level === 'over'
        ? [unitOf(finding.chain)]
        : findings.flatMap((o) => (o.kind === 'overload' && o.level !== 'over' ? [unitOf(o.chain)] : []));
    case 'unit-overload':
      return finding.chainsToMove > 0
        ? [finding.unit]
        : findings.flatMap((o) => (o.kind === 'unit-overload' && o.chainsToMove === 0 ? [o.unit] : []));
    case 'no-ports':
      return [0];
    case 'port-changed':
      // One message for all moved chains: the unit of the plan and the one each is on now
      return findings.flatMap((o) => (o.kind === 'port-changed' ? [o.stored.unit, o.port?.unit ?? 0] : []));
    case 'start-unit':
      // A unit that the project does not have is a matter of the screen: the text names no other one
      return finding.problem === 'no-unit'
        ? []
        : [finding.startUnit, ...(finding.rest ?? (finding.unit === null ? [] : [finding.unit]))];
    case 'duplicate':
    case 'removed-panel': {
      // It counts the panels only: the units are those of the chains that run over them
      const named = new Set(finding.panels);
      return chains.flatMap((chain, i) => (chain.panels.some((key) => named.has(key)) ? [unitOf(i)] : []));
    }
    default:
      return [];
  }
}

/** What the sidebar says about the data of a screen. Gaps and loose panels are chips of the status bar. */
export function getDataMessages(
  screen: PatternConfig,
  cabling: DataCabling,
  findings: readonly Finding[],
  backup: boolean,
): ViewMessage[] {
  const result = cabling.screens.find((s) => s.id === screen.id);
  if (!result) return [];
  const chains = getDataChains(result, cabling.units.length);
  const say = (finding: Finding, i: number): ViewMessage | null => {
    const id = `${finding.kind}-${i}`;
    switch (finding.kind) {
      case 'overload': {
        const { label } = chains[finding.chain]!;
        if (finding.level !== 'over') return nearLimit(findings, finding, id, chains);
        const { excess, narrow, maxPanels } = finding;
        const portPx = cabling.capacity?.portPx ?? 0;
        const byPanels = finding.reason === 'panels' && maxPanels !== null;
        const text = byPanels
          ? formatPanelCountOverload(label, maxPanels, excess)
          : formatPortOverload(label, portPx, excess, narrow);
        const body = byPanels
          ? formatGroupedPortOverload({ maxPanels }, excess)
          : formatGroupedPortOverload({ portPx }, excess, narrow);
        return { ...message(finding, id, text), group: { name: label, body } };
      }
      case 'unit-overload': {
        if (finding.chainsToMove > 0) return message(finding, id, formatUnitOverload(finding));
        // Units that are only close to their limit: one warning, where the first one stood
        const near = findings.flatMap((o) => (o.kind === 'unit-overload' && o.chainsToMove === 0 ? [o] : []));
        return near[0] === finding ? message(finding, id, formatUnitsNearLimit(near.map((o) => o.unit))) : null;
      }
      case 'no-ports':
        return message(finding, id, formatNoPorts(screen.screenName, finding, backup), [
          'add-units',
          ...(backup ? (['backup-off'] as const) : []),
        ]);
      case 'port-changed': {
        // One box for all of them, where the first one stood: there is one thing to do about it
        const moved = findings.filter((other) => other.kind === 'port-changed');
        if (moved[0] !== finding) return null;
        const text = moved.length === 1 ? formatPortChanged(finding) : formatPortsChanged(moved);
        return message(finding, id, text, moved.some((other) => other.port) ? ['accept-ports'] : []);
      }
      case 'start-unit':
        return message(finding, id, formatStartUnit(finding));
      case 'duplicate':
        return message(finding, id, formatDuplicate(finding.panels.length));
      case 'removed-panel':
        return message(finding, id, formatRemovedPanels(finding.panels.length));
      default:
        return null;
    }
  };
  const messages = findings.map((finding, i): ViewMessage | null => {
    const said = say(finding, i);
    if (!said || cabling.units.length < 2) return said;
    const units = [...new Set(getNamedUnits(finding, findings, result.chains))];
    return units.length > 0 ? { ...said, units } : said;
  });
  if (result.problem === 'panel-too-large') messages.unshift(plain('problem', PANEL_OVER_PORT_TEXT));
  return unique(messages);
}

export function getPowerMessages(
  result: PowerResult,
  findings: readonly Finding[],
  supply: SupplySetup,
  preset: string,
): ViewMessage[] {
  const chains = getPowerChains(result, supply);
  const messages = findings.map((finding, i): ViewMessage | null => {
    const id = `${finding.kind}-${i}`;
    switch (finding.kind) {
      case 'overload':
        if (finding.level !== 'over') return nearLimit(findings, finding, id, chains);
        return {
          ...message(finding, id, formatCircuitOverload(chains[finding.chain]!.label, finding)),
          group: {
            name: formatCircuit(result.chains[finding.chain]!.circuit),
            body: formatGroupedCircuitOverload(finding),
          },
        };
      case 'breaker-above':
        return message(finding, id, formatBreakerAbove(finding.breakerA, finding.part, finding.ratingA));
      case 'maker-chosen':
        return message(finding, id, formatMakerChosen(finding, supply.loadPercent, preset));
      case 'duplicate':
        return message(finding, id, formatDuplicate(finding.panels.length));
      case 'removed-panel':
        return message(finding, id, formatRemovedPanels(finding.panels.length));
      default:
        return null;
    }
  });
  if (result.problem === 'panel-too-large') messages.unshift(plain('problem', PANEL_OVER_CIRCUIT_TEXT));
  if (result.problem === 'voltage') messages.unshift(plain('problem', VOLTAGE_TEXT));
  return unique(messages);
}

export interface StageNotice {
  id: string;
  text: string;
  details: string;
  /** A warning unless said otherwise. */
  tone?: 'error';
  /** Never cut: the hint and the metrics of the bar give way before it. */
  keep: true;
}

/**
 * The chips of the status bar: the number of red boxes of the sidebar, jumpers over removed panels and panels that
 * nothing feeds.
 */
export function getStageNotices(findings: readonly Finding[], messages: readonly ViewMessage[]): StageNotice[] {
  const notices: StageNotice[] = [];
  const errors = messages.filter((m) => m.tone === 'error');
  if (errors.length > 0) {
    notices.push({
      id: 'errors',
      text: formatErrorCount(errors.length),
      details: errors.map((m) => m.text).join(' '),
      tone: 'error',
      keep: true,
    });
  }
  for (const finding of findings) {
    if (finding.kind === 'gap-jumpers') {
      notices.push({
        id: finding.kind,
        text: formatGapJumpers(finding.jumpers.length),
        details: 'They cross removed panels. The figure on a jumper is the distance between panel centers.',
        keep: true,
      });
    } else if (finding.kind === 'unconnected') {
      notices.push({
        id: finding.kind,
        text: formatUnconnected(finding.panels.length),
        details: 'Panels that nothing feeds are marked on the screen.',
        keep: true,
      });
    }
  }
  return notices;
}

/** "Controller: 18 of 20 ports"; with two units and more "Project: 53 of 60 port pairs". Null without ports. */
export function getPortsMetric({ capacity, units }: DataCabling, backup: boolean): string | null {
  if (!capacity) return null;
  const used = units.reduce((sum, unit) => sum + unit.used, 0);
  const total = units.reduce((sum, unit) => sum + unit.slots, 0);
  return `${units.length > 1 ? 'Project' : 'Controller'}: ${formatPortsUsed(used, total, backup)}`;
}

export const formatKilowatts = (watts: number): string => `${formatDecimal(Math.round(watts / 100) / 10)} kW`;

/** The load column of a circuit: "90%", or "14/13" over a maker's figure, where the percent says nothing. */
export const formatLoadCell = (load: Pick<CircuitLoad, 'reason' | 'panels' | 'maxPanels' | 'percent'> | null): string =>
  !load ? '-' : load.reason === 'maker' ? `${load.panels}/${load.maxPanels}` : `${load.percent}%`;

/** "22.7 / 11.3 kW" (max and average, said in the tooltip) and "875 kg" of one screen: short for a narrow bar. */
export function getPowerMetrics({ totals }: Pick<PowerResult, 'totals'>, units: Units): StatusMetric[] {
  if (!totals) return [];
  const max = formatKilowatts(totals.maxW);
  const load: StatusMetric =
    totals.avgW === null
      ? `${max} max`
      : { text: `${max.replace(' kW', '')} / ${formatKilowatts(totals.avgW)}`, tooltip: 'Max power / average power' };
  return totals.weightKg === null ? [load] : [load, formatTotalWeight(totals.weightKg, units)];
}

export interface EmptyStage {
  title: string;
  text: string;
}

/** What the stage says while there is no chain to draw, also after the last one was deleted. */
export function getEmptyStage(
  mode: 'data' | 'power',
  data: Pick<DataCabling, 'problem'> | null,
  power: Pick<PowerResult, 'limit' | 'problem'> | null,
  chains: number,
): EmptyStage | null {
  if (chains > 0) return null;
  const title = mode === 'data' ? 'No chains yet' : 'No circuits yet';
  if (mode === 'data') {
    if (data?.problem === 'no-controller') return { title, text: NO_CONTROLLER_TEXT };
    if (data?.problem) return { title, text: NO_PORT_LIMIT_TEXT };
  } else {
    if (power?.problem === 'no-power') return { title, text: NO_POWER_TEXT };
    if (power?.problem === 'voltage') return { title, text: VOLTAGE_TEXT };
  }
  const what = mode === 'data' ? 'chain' : 'circuit';
  return { title, text: `Use Auto route, or drag across panels to draw a ${what}.` };
}

/** The note of a row of the screen list: "-", "not routed", "9 ports", "no power data" (amber). */
export interface ScreenStatus {
  text: string;
  tone: 'plain' | 'warn' | 'error';
}

export function getDataStatus(result: DataScreenResult, problem: DataCabling['problem'], errors: number): ScreenStatus {
  if (problem) return { text: '-', tone: errors > 0 ? 'error' : 'plain' };
  if (!result.routed) return { text: 'not routed', tone: 'plain' };
  if (result.chains.length === 0) return { text: 'no ports', tone: errors > 0 ? 'error' : 'warn' };
  return { text: formatCount(result.chains.length, 'port'), tone: errors > 0 ? 'error' : 'plain' };
}

export function getPowerStatus(result: PowerResult, errors: number): ScreenStatus {
  if (!result.limit) {
    const text = result.problem === 'voltage' ? 'voltage too high' : 'no power data';
    return { text, tone: errors > 0 ? 'error' : 'warn' };
  }
  if (!result.routed) return { text: 'not routed', tone: errors > 0 ? 'error' : 'plain' };
  if (result.chains.length === 0) return { text: 'no circuits', tone: errors > 0 ? 'error' : 'warn' };
  return { text: formatCount(result.chains.length, 'circuit'), tone: errors > 0 ? 'error' : 'plain' };
}
