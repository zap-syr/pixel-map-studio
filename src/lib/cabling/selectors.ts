// The computed cabling of the project, kept between calls: a view asks on every render, and only what an input
// changed is computed again. Pure apart from the caches.
import type { CablingSetup, PowerRouting, ControllerSetup, DataRouting, PanelPower, SupplySetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { checkData, checkPower, checkProjectPower, isError, type Finding } from './checks';
import { getCapacity, type CapacityResult } from './controllers';
import { assignData, planScreenData, type DataCabling, type DataPlan } from './data';
import { createScreenCabling } from './defaults';
import { balanceProject, resolvePower, type PowerResult, type ProjectPower } from './power';

export interface ScreenFindings {
  findings: Finding[];
  errors: number; // Also a screen without a result counts
}

export interface DataView {
  result: DataCabling;
  screens: ScreenFindings[]; // In the order of the screens
  errors: number;
}

export interface PowerView {
  project: ProjectPower;
  screens: ScreenFindings[];
  projectFindings: Finding[];
  errors: number;
}

export interface CablingSelectors {
  data: (screens: readonly PatternConfig[], cabling: CablingSetup) => DataView;
  power: (screens: readonly PatternConfig[], cabling: CablingSetup) => PowerView;
}

// One object for every screen without an entry, so its result is kept too
const NO_CABLING = createScreenCabling();

const sameItems = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The last value, made again when one of the keys is another. */
function memo<T>() {
  let last: { keys: readonly unknown[]; value: T } | null = null;
  return (keys: readonly unknown[], make: () => T): T => {
    if (!last || !sameItems(last.keys, keys)) last = { keys, value: make() };
    return last.value;
  };
}

/** One value for every screen object; it goes with the screen. */
function memoByScreen<T>() {
  const entries = new WeakMap<PatternConfig, { keys: readonly unknown[]; value: T }>();
  return (screen: PatternConfig, keys: readonly unknown[], make: () => T): T => {
    const last = entries.get(screen);
    if (last && sameItems(last.keys, keys)) return last.value;
    const value = make();
    entries.set(screen, { keys, value });
    return value;
  };
}

/** A screen without a result (`stale-plan`, `panel-too-large`) is an error like any finding that is one. */
function withErrors(findings: Finding[], problem: string | null): ScreenFindings {
  const broken = problem === 'stale-plan' || problem === 'panel-too-large' ? 1 : 0;
  return { findings, errors: findings.filter(isError).length + broken };
}

const sum = (screens: readonly ScreenFindings[]) => screens.reduce((total, screen) => total + screen.errors, 0);

export function createCablingSelectors(): CablingSelectors {
  const capacity = memo<CapacityResult>();
  const plan = memoByScreen<DataPlan>();
  const assign = memo<DataView>();
  const power = memoByScreen<PowerResult>();
  const balance = memo<PowerView>();

  /** Every field but the number of units, so that a field added later is part of the key as well. */
  const limitsOf = (controller: ControllerSetup) => {
    const { units: _, ...limits } = controller;
    return capacity([JSON.stringify(limits)], () => getCapacity(controller));
  };

  return {
    data(screens, cabling) {
      const limits = limitsOf(cabling.controller);
      const plans = screens.map((screen) => {
        const routing: DataRouting | null = (cabling.screens[screen.id] ?? NO_CABLING).data;
        return plan(screen, [routing, limits], () => planScreenData(screen, routing, limits.capacity));
      });
      return assign([limits, cabling.controller.units, ...plans], () => {
        const result = assignData(plans, limits, cabling.controller.units);
        const found = screens.map((screen, i) => withErrors(checkData(screen, result), result.screens[i]!.problem));
        return { result, screens: found, errors: sum(found) };
      });
    },

    power(screens, cabling) {
      const supply: SupplySetup = cabling.supply;
      const own = screens.map((screen) => cabling.screens[screen.id] ?? NO_CABLING);
      const results = screens.map((screen, i) => {
        const { panelPower, power: routing, useMakerFigure } = own[i]!;
        const keys: [PanelPower, PowerRouting | null, boolean, SupplySetup] = [panelPower, routing, useMakerFigure, supply];
        return power(screen, keys, () => resolvePower(screen, own[i]!, supply));
      });
      return balance([supply, ...results], () => {
        const project = balanceProject(results, supply);
        const found = screens.map((screen, i) =>
          withErrors(checkPower(screen, project.screens[i]!, own[i]!, supply), results[i]!.problem),
        );
        return { project, screens: found, projectFindings: checkProjectPower(project), errors: sum(found) };
      });
    },
  };
}

export const cablingSelectors = createCablingSelectors();
