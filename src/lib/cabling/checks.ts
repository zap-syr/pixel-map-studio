// What is wrong or worth a look in the plan of one screen. Texts are in text.ts. Pure.
import type { PanelKey, ScreenCabling, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import type { DataCabling } from './data';
import { findJumpers, getPresentPanels, type Jumper, type PanelPitch, type ScreenGrid } from './grid';
import type { LoadLevel } from './load';
import { getCircuitLoad, type PowerResult, type SupplyPart } from './power';

/** Difference between the highest and lowest phase that is worth a warning. */
export const MAX_IMBALANCE = 0.15;

export type Finding =
  /** `chain` is the index in the screen's chains. */
  | { kind: 'overload'; level: LoadLevel; chain: number; reason: 'pixels' | 'panels' | 'current' | 'maker'; excess: number }
  | { kind: 'unit-overload'; level: LoadLevel; unit: number; px: number; totalPx: number; chainsToMove: number; pxAfterMove: number }
  | { kind: 'no-ports'; needed: number; available: number; units: number; panels: number }
  | { kind: 'unconnected'; panels: PanelKey[] }
  | { kind: 'duplicate'; panels: PanelKey[] }
  | { kind: 'removed-panel'; panels: PanelKey[] }
  | { kind: 'gap-jumpers'; jumpers: (Jumper & { chain: number })[] }
  | { kind: 'breaker-above'; part: Exclude<SupplyPart, 'breaker'>; breakerA: number; ratingA: number }
  /** The user takes the maker's figure, so a chain of that length draws more than the calculation allows. */
  | {
      kind: 'maker-chosen';
      panels: number;
      calculated: number;
      wattsPerPanel: number;
      amps: number;
      part: SupplyPart;
      ratingA: number;
      aboveRating: boolean; // More than the rating itself, not only above the share that may be used
    }
  | { kind: 'imbalance'; imbalance: number };

export function isError(finding: Finding): boolean {
  switch (finding.kind) {
    case 'overload':
    case 'unit-overload':
      return finding.level === 'over';
    case 'no-ports':
    case 'duplicate':
    case 'removed-panel':
      return true;
    default:
      return false;
  }
}

function checkPanels(
  screen: ScreenGrid & PanelPitch,
  chains: readonly { panels: readonly PanelKey[] }[],
  unconnected: PanelKey[],
): Finding[] {
  const present = getPresentPanels(screen);
  const seen = new Set<PanelKey>();
  const twice = new Set<PanelKey>();
  const gone = new Set<PanelKey>();
  for (const key of chains.flatMap((chain) => chain.panels)) {
    if (!present.has(key)) gone.add(key);
    if (seen.has(key)) twice.add(key);
    seen.add(key);
  }
  const jumpers = chains.flatMap((chain, i) =>
    findJumpers(chain.panels, screen).flatMap((jumper) => (jumper.crossesGap ? [{ ...jumper, chain: i }] : [])),
  );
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
  const findings: Finding[] = result.chains.flatMap(({ load }, chain): Finding[] =>
    load && load.reason ? [{ kind: 'overload', level: load.level, chain, reason: load.reason, excess: load.excess }] : [],
  );

  for (const unit of cabling.units) {
    if (unit.level === 'ok' || unit.totalPx === null || !unit.screens.some((s) => s.id === screen.id)) continue;
    const { level, px, totalPx, chainsToMove, pxAfterMove } = unit;
    findings.push({ kind: 'unit-overload', level, unit: unit.unit, px, totalPx, chainsToMove, pxAfterMove });
  }

  const unfed = result.chains.filter((chain) => !chain.port);
  if (cabling.capacity && unfed.length > 0) {
    findings.push({
      kind: 'no-ports',
      needed: result.chains.length,
      available: cabling.units.length * cabling.capacity.slots.length,
      units: cabling.units.length,
      panels: unfed.reduce((sum, chain) => sum + chain.panels.length, 0),
    });
  }

  // Panels of a chain without a port are counted above, not again as unconnected
  const inChain = new Set(result.chains.flatMap((chain) => chain.panels));
  const loose = result.unconnected.filter((key) => !inChain.has(key));
  return [...findings, ...checkPanels(screen, result.chains, loose)];
}

export function checkPower(
  screen: PatternConfig,
  result: PowerResult,
  cabling: ScreenCabling,
  supply: SupplySetup,
): Finding[] {
  const findings: Finding[] = [];
  const { limit } = result;
  const panel = cabling.panelPower;

  // Shown as soon as the values are known, also before routing
  for (const [part, ratingA] of [['connector', panel.connectorA], ['cable', supply.cableA]] as const) {
    if (supply.breakerA > ratingA) findings.push({ kind: 'breaker-above', part, breakerA: supply.breakerA, ratingA });
  }
  if (limit?.by === 'maker-chosen' && panel.maxW !== null) {
    const { amps } = getCircuitLoad(limit.panels, panel, supply, limit);
    findings.push({
      kind: 'maker-chosen',
      panels: limit.panels,
      calculated: limit.calculated,
      wattsPerPanel: panel.maxW,
      amps,
      part: limit.part,
      ratingA: limit.ratingA,
      aboveRating: amps > limit.ratingA,
    });
  }
  if (!result.routed) return findings;

  result.chains.forEach(({ load }, chain) => {
    if (load?.reason) findings.push({ kind: 'overload', level: load.level, chain, reason: load.reason, excess: load.excess });
  });
  // With fewer than three circuits one line is bound to stay empty, nothing to move
  if (result.phases && result.chains.length >= 3 && result.phases.imbalance > MAX_IMBALANCE) {
    findings.push({ kind: 'imbalance', imbalance: result.phases.imbalance });
  }
  return [...findings, ...checkPanels(screen, result.chains, result.unconnected)];
}
