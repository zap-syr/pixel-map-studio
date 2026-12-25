// Power circuits: the limit of one, their loads, phases and the totals of a screen. Planning aid only,
// sources in design/cabling-panels-power.md of the notes repository. Pure.
import type { PanelKey, PanelPower, PowerChain, ScreenCabling, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { getPresentPanels, type ScreenGrid } from './grid';
import { getLevel, toPercent, type LoadLevel } from './load';
import { autoRoute } from './route';

export type PowerScreen = ScreenGrid & Pick<PatternConfig, 'id' | 'screenName'>;

const BTU_PER_WATT_HOUR = 3.412;

export type SupplyPart = 'breaker' | 'connector' | 'cable';

/** The lowest rated part of a circuit: a chain passes all its current through each of them. */
export function getLowestRating(panel: PanelPower, supply: SupplySetup): { part: SupplyPart; ratingA: number } {
  const parts: { part: SupplyPart; ratingA: number }[] = [
    { part: 'breaker', ratingA: supply.breakerA },
    { part: 'connector', ratingA: panel.connectorA },
    { part: 'cable', ratingA: supply.cableA },
  ];
  // On a tie the earlier one is named
  return parts.reduce((low, next) => (next.ratingA < low.ratingA ? next : low));
}

/** Makers give panels per chain for 220 V and for 110 V mains. */
export function getMakerFigure(panel: PanelPower, voltage: number): number | null {
  return voltage >= 180 ? panel.makerChain230 : panel.makerChain120;
}

export interface CircuitLimit {
  panels: number;             // Of one circuit
  calculated: number;
  maker: number | null;
  by: SupplyPart | 'maker' | 'maker-chosen';
  part: SupplyPart;           // The lowest rated part
  ratingA: number;
  maxWatts: number;           // What the calculation lets a circuit draw
}

/** Null without the maximum power of a panel: never a guess. */
export function getCircuitLimit(panel: PanelPower, supply: SupplySetup, useMakerFigure: boolean): CircuitLimit | null {
  if (panel.maxW === null || !(panel.maxW > 0)) return null;
  const { part, ratingA } = getLowestRating(panel, supply);
  const maxWatts = supply.voltage * ratingA * (supply.loadPercent / 100) * panel.powerFactor;
  // The small addition keeps an exact multiple from losing a panel to floating point
  const calculated = Math.max(0, Math.floor(maxWatts / panel.maxW + 1e-9));
  const maker = getMakerFigure(panel, supply.voltage);
  const base = { calculated, maker, part, ratingA, maxWatts };
  if (maker !== null && maker < calculated) return { ...base, panels: maker, by: 'maker' };
  if (useMakerFigure && maker !== null && maker > calculated) return { ...base, panels: maker, by: 'maker-chosen' };
  return { ...base, panels: calculated, by: part };
}

export interface CircuitLoad {
  panels: number;
  watts: number;            // At maximum power
  avgWatts: number | null;
  amps: number;
  percent: number;          // Of what the calculation allows
  level: LoadLevel;
  reason: 'current' | 'maker' | null;
  excess: number;           // Panels beyond the limit that is broken
}

export function getCircuitLoad(count: number, panel: PanelPower, supply: SupplySetup, limit: CircuitLimit): CircuitLoad {
  const watts = count * (panel.maxW ?? 0);
  const ratio = watts / limit.maxWatts;
  const overMaker = limit.by === 'maker' && count > limit.panels;
  const byCurrent = getLevel(ratio);
  const level = overMaker ? 'over' : byCurrent;
  let reason: CircuitLoad['reason'] = null;
  let excess = 0;
  if (byCurrent !== 'ok') reason = 'current';
  if (byCurrent === 'over') excess = count - limit.calculated;
  if (overMaker) {
    reason = 'maker';
    excess = count - limit.panels;
  }
  return {
    panels: count,
    watts,
    avgWatts: panel.avgW === null ? null : count * panel.avgW,
    amps: watts / (supply.voltage * panel.powerFactor),
    percent: toPercent(ratio),
    level,
    reason,
    excess,
  };
}

export interface PowerTotals {
  panels: number;
  maxW: number;
  avgW: number | null;
  kVA: number;                // At maximum power
  amps: number;               // Total current: of the one phase, or per line when three phases are even
  btuPerHour: number;         // Heat at maximum
  avgBtuPerHour: number | null;
  weightKg: number | null;    // Panels only
}

export function getPowerTotals(panels: number, panel: PanelPower, supply: SupplySetup): PowerTotals | null {
  if (panel.maxW === null || !(panel.maxW > 0)) return null;
  const maxW = panels * panel.maxW;
  const avgW = panel.avgW === null ? null : panels * panel.avgW;
  // Three line-to-neutral legs or three line pairs share the load; a line-to-line system has sqrt(3) in place of 3
  const spread = supply.phases === 1 ? 1 : isLineToLine(supply) ? Math.sqrt(3) : 3;
  return {
    panels,
    maxW,
    avgW,
    kVA: maxW / panel.powerFactor / 1000,
    amps: maxW / (spread * supply.voltage * panel.powerFactor),
    btuPerHour: maxW * BTU_PER_WATT_HOUR,
    avgBtuPerHour: avgW === null ? null : avgW * BTU_PER_WATT_HOUR,
    weightKg: panel.weightKg === null ? null : panels * panel.weightKg,
  };
}

// ---------- Phases ----------

/**
 * Whether a three phase circuit sits between two lines. 200 to 208 V circuits of a three phase supply do
 * (208Y/120 in North America, 200 V in Japan); 120 V and 220 to 240 V circuits go from a line to neutral.
 */
export function isLineToLine(supply: Pick<SupplySetup, 'phases' | 'voltage'>): boolean {
  return supply.phases === 3 && supply.voltage >= 190 && supply.voltage < 220;
}

/** What `phase` 0, 1, 2 of a circuit means. */
export function getPhaseNames(supply: Pick<SupplySetup, 'phases' | 'voltage'>): readonly string[] {
  return isLineToLine(supply) ? ['L1-L2', 'L2-L3', 'L3-L1'] : ['L1', 'L2', 'L3'];
}

/** Largest circuits first, each to the least loaded phase. A phase chosen by hand is kept. */
export function balancePhases(circuits: readonly { watts: number; phase: number | null }[]): number[] {
  const loads = [0, 0, 0];
  const phases = circuits.map((circuit) => circuit.phase);
  circuits.forEach((circuit) => {
    if (circuit.phase !== null) loads[circuit.phase] = loads[circuit.phase]! + circuit.watts;
  });
  const open = circuits.flatMap((circuit, i) => (circuit.phase === null ? [{ i, watts: circuit.watts }] : []));
  // Stable, so equal circuits go L1, L2, L3, L1 in their order
  for (const { i, watts } of open.sort((a, b) => b.watts - a.watts)) {
    const phase = loads.indexOf(Math.min(...loads));
    phases[i] = phase;
    loads[phase] = loads[phase]! + watts;
  }
  return phases.map((phase) => phase ?? 0);
}

export interface PhaseLoads {
  amps: [number, number, number]; // Line currents L1, L2, L3
  imbalance: number;              // (highest - lowest) / highest, 0 to 1
}

/**
 * Current of each line of a three phase supply; null for single phase. Pass the circuits of several screens
 * together for their common supply. Line-to-line circuits load two lines each: with equal power factors the
 * line current is the vector sum of the two pair currents, 120 degrees apart. Harmonics and the neutral are
 * not calculated.
 */
export function getPhaseLoads(
  circuits: readonly { amps: number; phase: number | null }[],
  supply: Pick<SupplySetup, 'phases' | 'voltage'>,
): PhaseLoads | null {
  if (supply.phases === 1) return null;
  const sum = [0, 0, 0];
  for (const { amps, phase } of circuits) {
    if (phase !== null) sum[phase] = sum[phase]! + amps;
  }
  const [a, b, c] = sum as [number, number, number];
  const pair = (x: number, y: number) => Math.sqrt(x * x + y * y + x * y);
  const amps: [number, number, number] = isLineToLine(supply) ? [pair(a, c), pair(b, a), pair(c, b)] : [a, b, c];
  const max = Math.max(...amps);
  return { amps, imbalance: max > 0 ? (max - Math.min(...amps)) / max : 0 };
}

// ---------- A screen ----------

export interface ResolvedPowerChain {
  panels: PanelKey[];
  circuit: number;           // C1, C2, ...
  phase: number | null;      // null for single phase
  load: CircuitLoad | null;  // null without a result
}

export interface PowerResult {
  id: string;
  name: string;
  routed: boolean;
  edited: boolean;
  problem: 'no-power' | 'panel-too-large' | null;
  limit: CircuitLimit | null;
  chains: ResolvedPowerChain[];
  totals: PowerTotals | null;  // Of all present panels, routed or not
  phases: PhaseLoads | null;
  unconnected: PanelKey[];     // Present panels in no circuit; empty for a screen that is not routed
}

/** Keeps the stored numbers and gives the others the lowest free ones. */
function numberCircuits(chains: readonly PowerChain[]): number[] {
  const used = new Set<number>();
  const kept = chains.map(({ circuit }) => {
    if (circuit === null || used.has(circuit)) return null;
    used.add(circuit);
    return circuit;
  });
  let next = 1;
  return kept.map((number) => {
    if (number !== null) return number;
    while (used.has(next)) next++;
    used.add(next);
    return next;
  });
}

export function resolvePower(screen: PowerScreen, cabling: ScreenCabling, supply: SupplySetup): PowerResult {
  const { panelPower: panel, power: routing } = cabling;
  const present = getPresentPanels(screen);
  const limit = getCircuitLimit(panel, supply, cabling.useMakerFigure);
  let problem: PowerResult['problem'] = limit ? null : 'no-power';

  let stored: PowerChain[] = [];
  if (routing?.edited) stored = routing.chains;
  else if (routing && limit) {
    const paths = autoRoute(screen, routing.settings, (extent) => extent.count <= limit.panels);
    if (paths === null) problem = 'panel-too-large';
    stored = (paths ?? []).map((panels) => ({ panels, circuit: null, phase: null }));
  }

  const numbers = numberCircuits(stored);
  const loads = stored.map((chain) => (limit ? getCircuitLoad(chain.panels.length, panel, supply, limit) : null));
  const balanced =
    supply.phases === 3
      ? balancePhases(stored.map((chain, i) => ({ watts: loads[i]?.watts ?? 0, phase: chain.phase })))
      : null;
  const chains = stored.map((chain, i): ResolvedPowerChain => ({
    panels: chain.panels,
    circuit: numbers[i]!,
    phase: balanced ? balanced[i]! : null,
    load: loads[i]!,
  }));

  let unconnected: PanelKey[] = [];
  if (routing && limit) {
    const fed = new Set(stored.flatMap((chain) => chain.panels));
    unconnected = [...present].filter((key) => !fed.has(key));
  }

  return {
    id: screen.id,
    name: screen.screenName,
    routed: routing !== null,
    edited: routing?.edited ?? false,
    problem,
    limit,
    chains,
    totals: getPowerTotals(present.size, panel, supply),
    phases: limit
      ? getPhaseLoads(chains.map((chain) => ({ amps: chain.load!.amps, phase: chain.phase })), supply)
      : null,
    unconnected,
  };
}

/** The circuits of a screen as an edited plan with their numbers, the start of every change by hand. */
export function toEditedPower(
  routing: NonNullable<ScreenCabling['power']>,
  result: PowerResult,
): NonNullable<ScreenCabling['power']> {
  if (routing.edited) return routing;
  return {
    ...routing,
    edited: true,
    // The phases stay automatic until one is chosen by hand
    chains: result.chains.map(({ panels, circuit }) => ({ panels: [...panels], circuit, phase: null })),
  };
}
