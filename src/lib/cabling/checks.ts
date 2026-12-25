// What is wrong or worth a look in the plan of one screen, and of the project. Texts are in text.ts. Pure.
import type { PanelKey, PortRef, ScreenCabling, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import type { PortProblem } from './controllers';
import type { DataCabling } from './data';
import { findJumpers, getPanelIndex, getPresentMask, getUnfedPanels, type Jumper, type PanelPitch, type ScreenGrid } from './grid';
import type { LoadLevel } from './load';
import { getCircuitLoad, type PowerResult, type ProjectPower, type SupplyPart } from './power';

/** Difference between the highest and lowest phase that is worth a warning. */
export const MAX_IMBALANCE = 0.15;

/** Compared in whole percent, as it is shown: never "15%, over 15%". */
export function isImbalanced(imbalance: number): boolean {
  return Math.round(imbalance * 100) > Math.round(MAX_IMBALANCE * 100);
}

export type Finding =
  /** `chain` is the index in the screen's chains. `maxPanels` is set where panels are limited. */
  | {
      kind: 'overload';
      level: LoadLevel;
      chain: number;
      reason: 'pixels' | 'panels' | 'current' | 'maker';
      excess: number;
      panels: number;
      maxPanels: number | null;
      narrow: boolean; // Counted as 128 px wide
    }
  | { kind: 'unit-overload'; level: LoadLevel; unit: number; px: number; totalPx: number; chainsToMove: number; pxAfterMove: number }
  | {
      kind: 'no-ports';
      reason: 'ports' | 'pixels'; // No free port left, or no unit has the pixels for another chain
      needed: number;             // Chains of this screen
      available: number;          // Ports this screen could have: its own and the free ones
      shared: boolean;            // Other screens hold ports of these units
      chainsLeft: number;
      totalPx: number | null;
      units: number;
      panels: number;
    }
  /** The plan says `stored`, the chain can only go to `port`: replug, or change the plan. */
  | { kind: 'port-changed'; chain: number; stored: PortRef; port: PortRef | null; problem: PortProblem; units: number }
  /** `unit` holds the first chain that was to start there; `partly` when other chains are on the start unit. */
  | {
      kind: 'start-unit'; startUnit: number; problem: 'no-unit' | 'full'; unit: number | null; partly: boolean;
      rest?: number[]; // Set when the other chains are on several units
    }
  | { kind: 'unconnected'; panels: PanelKey[] }
  | { kind: 'duplicate'; panels: PanelKey[] }
  | { kind: 'removed-panel'; panels: PanelKey[] }
  | { kind: 'gap-jumpers'; jumpers: (Jumper & { chain: number })[] }
  | { kind: 'breaker-above'; part: Exclude<SupplyPart, 'breaker'>; breakerA: number; ratingA: number }
  /** The user takes the maker's figure: circuits draw more than the calculation allows. */
  | {
      kind: 'maker-chosen';
      level: 'near' | 'over';  // Over when the current is above the rating itself
      panels: number;          // Of the longest such circuit
      calculated: number;
      wattsPerPanel: number;
      amps: number;
      part: SupplyPart;
      ratingA: number;
      aboveRating: boolean;
    }
  /** Of the whole project. */
  | { kind: 'imbalance'; imbalance: number };

export function isError(finding: Finding): boolean {
  switch (finding.kind) {
    case 'overload':
    case 'unit-overload':
    case 'maker-chosen':
      return finding.level === 'over';
    case 'no-ports':
    case 'port-changed':
    case 'duplicate':
    case 'removed-panel':
      return true;
    default:
      return false;
  }
}

/** `edited`: only chains made by hand can hold a panel twice or one the screen no longer has. */
function checkPanels(
  screen: ScreenGrid & PanelPitch,
  chains: readonly { panels: readonly PanelKey[] }[],
  unconnected: PanelKey[],
  edited: boolean,
): Finding[] {
  const mask = getPresentMask(screen);
  const twice = new Set<PanelKey>();
  const gone = new Set<PanelKey>();
  if (edited) {
    const seen = new Uint8Array(mask.length);
    for (const chain of chains) {
      for (const key of chain.panels) {
        const index = getPanelIndex(key, screen);
        if (index < 0 || mask[index] === 0) gone.add(key);
        else if (seen[index] === 1) twice.add(key);
        else seen[index] = 1;
      }
    }
  }
  const jumpers: (Jumper & { chain: number })[] = [];
  // No gap to cross on a screen without removed panels
  if (screen.removedPanels.length > 0) {
    chains.forEach((chain, i) => {
      for (const jumper of findJumpers(chain.panels, screen, mask)) {
        if (jumper.crossesGap) jumpers.push({ ...jumper, chain: i });
      }
    });
  }
  const findings: Finding[] = [];
  if (twice.size > 0) findings.push({ kind: 'duplicate', panels: [...twice] });
  if (gone.size > 0) findings.push({ kind: 'removed-panel', panels: [...gone] });
  if (unconnected.length > 0) findings.push({ kind: 'unconnected', panels: unconnected });
  if (jumpers.length > 0) findings.push({ kind: 'gap-jumpers', jumpers });
  return findings;
}

export function checkData(screen: PatternConfig, cabling: DataCabling): Finding[] {
  const result = cabling.screens.find((s) => s.id === screen.id);
  if (!result?.routed) return [];
  const findings: Finding[] = [];
  const units = cabling.units.length;

  result.chains.forEach(({ load, stored, port, problem }, chain) => {
    if (load?.reason) {
      const { level, reason, excess, panels, maxPanels, narrow } = load;
      findings.push({ kind: 'overload', level, chain, reason, excess, panels, maxPanels, narrow });
    }
    if (stored && problem) findings.push({ kind: 'port-changed', chain, stored, port, problem, units });
  });

  if (result.startUnit !== null && result.startProblem) {
    // The chain the problem was found on: a stored port decides for its chain, not the start unit
    const placed = result.chains.find((chain) => !chain.stored) ?? result.chains[0];
    const partly = result.chains.some((chain) => chain.port?.unit === result.startUnit);
    // The rest of a screen can be spread, and naming one unit of it would claim all of it is there
    const rest = [...new Set(result.chains.flatMap((chain) => (chain.port ? [chain.port.unit] : [])))]
      .filter((unit) => unit !== result.startUnit)
      .sort((a, b) => a - b);
    findings.push({
      kind: 'start-unit',
      startUnit: result.startUnit,
      problem: result.startProblem,
      unit: placed?.port?.unit ?? null,
      partly,
      ...(partly && rest.length > 1 ? { rest } : {}),
    });
  }

  for (const unit of cabling.units) {
    if (unit.level === 'ok' || unit.totalPx === null || !unit.screens.some((s) => s.id === screen.id)) continue;
    const { level, px, totalPx, chainsToMove, pxAfterMove } = unit;
    findings.push({ kind: 'unit-overload', level, unit: unit.unit, px, totalPx, chainsToMove, pxAfterMove });
  }

  const unfed = result.chains.filter((chain) => !chain.port);
  if (cabling.capacity && unfed.length > 0) {
    const free = cabling.units.reduce((sum, unit) => sum + unit.freePorts.length, 0);
    const available = result.chains.length - unfed.length + free;
    findings.push({
      kind: 'no-ports',
      reason: free > 0 ? 'pixels' : 'ports',
      needed: result.chains.length,
      available,
      shared: available < units * cabling.capacity.slots.length,
      chainsLeft: unfed.length,
      totalPx: cabling.capacity.totalPx,
      units,
      panels: unfed.reduce((sum, chain) => sum + chain.panels.length, 0),
    });
  }

  // Panels of a chain without a port are counted above, not again as unconnected
  let loose: PanelKey[] = [];
  if (cabling.capacity) loose = unfed.length === 0 ? result.unconnected : getUnfedPanels(screen, result.chains);
  return [...findings, ...checkPanels(screen, result.chains, loose, result.edited)];
}

function checkMakerChoice(result: PowerResult, cabling: ScreenCabling, supply: SupplySetup): Finding[] {
  const { limit } = result;
  const panel = cabling.panelPower;
  if (limit?.by !== 'maker-chosen' || panel.maxW === null) return [];
  // The longest circuit that leans on the choice; before routing, one of the maker's length
  const chosen = result.chains.flatMap(({ load }) => (load?.reason === 'maker-chosen' ? [load.panels] : []));
  if (result.routed && chosen.length === 0) return [];
  const load = getCircuitLoad(result.routed ? Math.max(...chosen) : limit.panels, panel, supply, limit);
  const aboveRating = load.amps > limit.ratingA;
  return [{
    kind: 'maker-chosen',
    level: aboveRating ? 'over' : 'near',
    panels: load.panels,
    calculated: limit.calculated,
    wattsPerPanel: panel.maxW,
    amps: load.amps,
    part: limit.part,
    ratingA: limit.ratingA,
    aboveRating,
  }];
}

export function checkPower(
  screen: PatternConfig,
  result: PowerResult,
  cabling: ScreenCabling,
  supply: SupplySetup,
): Finding[] {
  const findings: Finding[] = [];
  const panel = cabling.panelPower;

  // Shown as soon as the values are known, also before routing
  for (const [part, ratingA] of [['connector', panel.connectorA], ['cable', supply.cableA]] as const) {
    if (supply.breakerA > ratingA) findings.push({ kind: 'breaker-above', part, breakerA: supply.breakerA, ratingA });
  }
  findings.push(...checkMakerChoice(result, cabling, supply));
  if (!result.routed) return findings;

  result.chains.forEach(({ load }, chain) => {
    if (!load?.reason || load.reason === 'maker-chosen') return;
    const { level, reason, excess, panels, maxPanels } = load;
    findings.push({ kind: 'overload', level, chain, reason, excess, panels, maxPanels, narrow: false });
  });
  return [...findings, ...checkPanels(screen, result.chains, result.unconnected, result.edited)];
}

/** Phases are balanced, and judged, over the whole project. */
export function checkProjectPower({ screens, phases }: ProjectPower): Finding[] {
  // With fewer than three circuits one line is bound to stay empty, nothing to move
  const circuits = screens.reduce((sum, screen) => sum + screen.chains.filter((chain) => chain.load).length, 0);
  return phases && circuits >= 3 && isImbalanced(phases.imbalance)
    ? [{ kind: 'imbalance', imbalance: phases.imbalance }]
    : [];
}
