// Power circuits: the limit of one, their loads, phases and the totals of a screen. Planning aid only,
// sources in design/cabling-panels-power.md of the notes repository. Pure.
// Two steps, so the costly one can be memoized: `resolvePower` for each screen, `balanceProject` for the phases.
import type { CablingSetup, PanelKey, PanelPower, PowerChain, PowerRouting, ScreenCabling, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { createPanelPower, createScreenCabling } from './defaults';
import { getPresentMask, getUnfedPanels, type ScreenGrid } from './grid';
import { getLevel, toPercent, type LoadLevel } from './load';
import { autoRoute } from './route';
import type { Unverified } from './unverified';

export type PowerScreen = ScreenGrid & Pick<PatternConfig, 'id' | 'screenName'>;

const BTU_PER_WATT_HOUR = 3.412;

/** `voltage` is that of one circuit; mains circuits of panels are 100 to 240 V. */
export const MAX_CIRCUIT_VOLTAGE = 250;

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

export type PowerProblem = 'no-power' | 'voltage';

/** Why there is no result at all. */
export function getPowerProblem(panel: PanelPower, supply: SupplySetup): PowerProblem | null {
  if (panel.maxW === null || !(panel.maxW > 0)) return 'no-power';
  return supply.voltage > 0 && supply.voltage <= MAX_CIRCUIT_VOLTAGE ? null : 'voltage';
}

export interface CircuitLimit {
  panels: number;             // Of one circuit
  calculated: number;
  maker: number | null;
  by: SupplyPart | 'maker' | 'maker-chosen';
  part: SupplyPart;           // The lowest rated part
  ratingA: number;
  maxWatts: number;           // What the calculation lets a circuit draw
  unverified: Unverified[];
}

/** Null without the maximum power of a panel (never a guess) or with a voltage no circuit has. */
export function getCircuitLimit(panel: PanelPower, supply: SupplySetup, useMakerFigure: boolean): CircuitLimit | null {
  if (getPowerProblem(panel, supply)) return null;
  const { part, ratingA } = getLowestRating(panel, supply);
  const maxWatts = supply.voltage * ratingA * (supply.loadPercent / 100) * panel.powerFactor;
  // The small addition keeps an exact multiple from losing a panel to floating point
  const calculated = Math.max(0, Math.floor(maxWatts / panel.maxW! + 1e-9));
  const maker = getMakerFigure(panel, supply.voltage);
  const unverified: Unverified[] = [];
  const defaults = createPanelPower();
  if (panel.source.trim() === '') unverified.push('panel-source');
  if (panel.powerFactor === defaults.powerFactor) unverified.push('power-factor-default');
  if (panel.connectorA === defaults.connectorA) unverified.push('connector-default');
  const base = { calculated, maker, part, ratingA, maxWatts, unverified };
  if (maker !== null && maker < calculated) return { ...base, panels: maker, by: 'maker' };
  if (useMakerFigure && maker !== null && maker > calculated) return { ...base, panels: maker, by: 'maker-chosen' };
  return { ...base, panels: calculated, by: part };
}

export interface CircuitLoad {
  panels: number;
  maxPanels: number;        // The limit of the circuit
  watts: number;            // At maximum power
  avgWatts: number | null;
  amps: number;
  percent: number;          // Current against what the calculation allows
  level: LoadLevel;
  /** `maker`: more panels than the maker allows. `maker-chosen`: above the calculation by the user's choice. */
  reason: 'current' | 'maker' | 'maker-chosen' | null;
  excess: number;           // Panels beyond the limit that is broken
}

export function getCircuitLoad(count: number, panel: PanelPower, supply: SupplySetup, limit: CircuitLimit): CircuitLoad {
  const watts = count * (panel.maxW ?? 0);
  const ratio = watts / limit.maxWatts;
  const amps = watts / (supply.voltage * panel.powerFactor);
  const byCurrent = getLevel(ratio);
  let level = byCurrent;
  let reason: CircuitLoad['reason'] = byCurrent === 'ok' ? null : 'current';
  let excess = byCurrent === 'over' ? count - limit.calculated : 0;
  if ((limit.by === 'maker' || limit.by === 'maker-chosen') && count > limit.panels) {
    level = 'over';
    reason = 'maker';
    excess = count - limit.panels;
  } else if (limit.by === 'maker-chosen' && byCurrent === 'over') {
    // The user's choice is one warning for the screen: amber, red only beyond the rating itself
    level = amps > limit.ratingA ? 'over' : 'near';
    reason = 'maker-chosen';
    excess = 0;
  }
  return {
    panels: count,
    maxPanels: limit.panels,
    watts,
    avgWatts: panel.avgW === null ? null : count * panel.avgW,
    amps,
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
  if (getPowerProblem(panel, supply)) return null;
  const maxW = panels * panel.maxW!;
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

/** The lines of a three phase supply: what every current figure of `PhaseLoads` belongs to. */
export const LINE_NAMES = ['L1', 'L2', 'L3'] as const;

/** What `phase` 0, 1, 2 of a circuit means: what it is connected to, a line or a pair of lines. */
export function getPhaseNames(supply: Pick<SupplySetup, 'phases' | 'voltage'>): readonly string[] {
  return isLineToLine(supply) ? ['L1-L2', 'L2-L3', 'L3-L1'] : LINE_NAMES;
}

/**
 * A phase for every circuit: the chosen ones are kept and counted first, then each open one takes the least
 * loaded phase so far, in the order given.
 */
export function balancePhases(circuits: readonly { amps: number; phase: number | null }[]): number[] {
  const loads = [0, 0, 0];
  for (const { amps, phase } of circuits) if (phase !== null) loads[phase] = loads[phase]! + amps;
  return circuits.map(({ amps, phase }) => {
    if (phase !== null) return phase;
    // Sums of the same currents in another order must still count as equal
    let least = 0;
    for (let i = 1; i < 3; i++) if (loads[i]! < loads[least]! - 1e-9) least = i;
    loads[least] = loads[least]! + amps;
    return least;
  });
}

export interface PhaseLoads {
  amps: [number, number, number]; // Line currents L1, L2, L3
  imbalance: number;              // (highest - lowest) / highest, 0 to 1
}

/**
 * Current of each line of a three phase supply; null for single phase. Line-to-line circuits load two lines
 * each: with equal power factors the line current is the vector sum of the two pair currents, 120 degrees
 * apart. Harmonics and the neutral are not calculated.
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
  phase: number | null;      // null for single phase, and before `balanceProject` unless chosen
  load: CircuitLoad | null;  // null without a result
}

export interface PowerResult {
  id: string;
  name: string;
  routed: boolean;
  edited: boolean;
  problem: PowerProblem | 'panel-too-large' | null;
  limit: CircuitLimit | null;
  chains: ResolvedPowerChain[];
  totals: PowerTotals | null;  // Of all present panels, routed or not
  phases: PhaseLoads | null;   // Of this screen alone, filled by `balanceProject`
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

/**
 * The circuits of one screen without automatic phases. It depends on the screen, its cabling and the supply
 * alone: memoize it on those.
 */
export function resolvePower(screen: PowerScreen, cabling: ScreenCabling, supply: SupplySetup): PowerResult {
  const { panelPower: panel, power: routing } = cabling;
  const limit = getCircuitLimit(panel, supply, cabling.useMakerFigure);
  let problem: PowerResult['problem'] = getPowerProblem(panel, supply);

  let stored: PowerChain[] = [];
  if (routing?.edited) stored = routing.chains;
  else if (routing && limit) {
    const paths = autoRoute(screen, routing.settings, (extent) => extent.count <= limit.panels);
    if (paths === null) problem = 'panel-too-large';
    stored = (paths ?? []).map((panels) => ({ panels, circuit: null, phase: null }));
  }

  const numbers = numberCircuits(stored);
  const chains = stored.map((chain, i): ResolvedPowerChain => ({
    panels: chain.panels,
    circuit: numbers[i]!,
    phase: supply.phases === 3 ? chain.phase : null,
    load: limit ? getCircuitLoad(chain.panels.length, panel, supply, limit) : null,
  }));
  const present = getPresentMask(screen).reduce((sum, one) => sum + one, 0);

  return {
    id: screen.id,
    name: screen.screenName,
    routed: !!routing,
    edited: routing?.edited ?? false,
    problem,
    limit,
    chains,
    totals: getPowerTotals(present, panel, supply),
    phases: null,
    // Automatic chains hold every present panel
    unconnected: routing && limit && (routing.edited || problem) ? getUnfedPanels(screen, stored) : [],
  };
}

export interface ProjectPower {
  screens: PowerResult[];    // With their phases, in the order given
  phases: PhaseLoads | null; // Of all circuits of the project together
  /** Screens with panels that the loads do not all include: not routed, no power data or panels in no circuit. */
  missing: { id: string; name: string }[];
}

/** Balances the phases over the whole project, screen by screen in list order. */
export function balanceProject(results: readonly PowerResult[], supply: SupplySetup): ProjectPower {
  const circuits = results.flatMap((result) =>
    result.chains.flatMap((chain) => (chain.load ? [{ amps: chain.load.amps, phase: chain.phase }] : [])),
  );
  const balanced = supply.phases === 3 ? balancePhases(circuits) : null;
  const all = circuits.map(({ amps }, i) => ({ amps, phase: balanced?.[i] ?? null }));
  let next = 0;
  const screens = results.map((result) => {
    const from = next;
    const chains = result.chains.map((chain) => (chain.load ? { ...chain, phase: all[next++]!.phase } : chain));
    return { ...result, chains, phases: result.limit ? getPhaseLoads(all.slice(from, next), supply) : null };
  });
  // Also a screen that is only partly fed
  const missing = results
    .filter((result) => result.totals?.panels !== 0)
    .filter((result) => result.unconnected.length > 0 || !result.chains.some((chain) => chain.load))
    .map(({ id, name }) => ({ id, name }));
  return { screens, phases: all.length > 0 ? getPhaseLoads(all, supply) : null, missing };
}

export function resolveProjectPower(
  screens: readonly PowerScreen[],
  cabling: Pick<CablingSetup, 'supply' | 'screens'>,
): ProjectPower {
  const results = screens.map((screen) =>
    resolvePower(screen, cabling.screens[screen.id] ?? createScreenCabling(), cabling.supply),
  );
  return balanceProject(results, cabling.supply);
}

/**
 * The circuits of a screen as an edited plan with fixed numbers and phases, out of the screen's result of
 * `balanceProject`. An automatic screen without circuits (no result yet) stays automatic. Changes go through
 * `editPower`, which calls this.
 */
export function toEditedPower(routing: PowerRouting, result: PowerResult): PowerRouting {
  if (!routing.edited && result.chains.length === 0) return routing;
  const chains = routing.edited
    ? routing.chains.map((chain, i) => ({
        ...chain,
        circuit: chain.circuit ?? result.chains[i]?.circuit ?? null,
        phase: chain.phase ?? result.chains[i]?.phase ?? null,
      }))
    : result.chains.map(({ panels, circuit, phase }) => ({ panels: [...panels], circuit, phase }));
  return { ...routing, edited: true, chains };
}
