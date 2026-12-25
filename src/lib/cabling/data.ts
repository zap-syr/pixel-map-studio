// Data chains: their load, automatic routing and the ports and units of the whole project. Pure.
// Two steps, so the costly one can be memoized: `planScreenData` for each screen, `assignData` for the project.
import type { CablingSetup, DataRouting, PanelKey, PortRef, RouteSettings } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import {
  getCapacity, getPortProblem, type CapacityProblem, type CapacityResult, type PortCapacity, type PortProblem,
} from './controllers';
import { EMPTY_EXTENT, addToExtent, getExtent, getRectanglePanels, getUnfedPanels, toCell, type Extent, type ScreenGrid } from './grid';
import { getLevel, toPercent, type LoadLevel } from './load';
import { autoRoute } from './route';
import type { Unverified } from './unverified';

export type DataScreen = ScreenGrid & Pick<PatternConfig, 'id' | 'screenName' | 'panelResX' | 'panelResY'>;
type PanelRes = Pick<PatternConfig, 'panelResX' | 'panelResY'>;

/** Pixels of a chain as the controller counts them; `narrow` when the 128 px width rule raised them. */
function countPx(extent: Extent, screen: PanelRes, capacity: PortCapacity): { px: number; narrow: boolean } {
  if (extent.count === 0) return { px: 0, narrow: false };
  const panels = capacity.countsRectangle ? getRectanglePanels(extent) : extent.count;
  const px = panels * screen.panelResX * screen.panelResY;
  // Only an area narrower than the rule's width is charged for it
  if ((extent.maxCol - extent.minCol + 1) * screen.panelResX >= capacity.minWidthPx) return { px, narrow: false };
  const least = capacity.minWidthPx * (extent.maxRow - extent.minRow + 1) * screen.panelResY;
  return least > px ? { px: least, narrow: true } : { px, narrow: false };
}

/** Whether a chain of this extent stays within one port. */
export function fitsPort(extent: Extent, screen: PanelRes, capacity: PortCapacity): boolean {
  if (capacity.maxPanels !== null && extent.count > capacity.maxPanels) return false;
  return countPx(extent, screen, capacity).px <= capacity.portPx;
}

export interface ChainLoad {
  panels: number;
  px: number;          // As the controller counts it
  percent: number;     // Of the pixels of a port
  level: LoadLevel;
  reason: 'pixels' | 'panels' | null; // Why it is not ok
  excess: number;      // Panels at the end of the chain that do not fit
  maxPanels: number | null;
  narrow: boolean;     // Counted as 128 px wide
}

export function getChainLoad(panels: readonly PanelKey[], screen: PanelRes, capacity: PortCapacity): ChainLoad {
  const { px, narrow } = countPx(getExtent(panels), screen, capacity);
  const ratio = px / capacity.portPx;
  const tooMany = capacity.maxPanels !== null && panels.length > capacity.maxPanels;
  const level = tooMany ? 'over' : getLevel(ratio);
  let excess = 0;
  if (level === 'over') {
    let extent = EMPTY_EXTENT;
    let fitting = 0;
    for (const key of panels) {
      extent = addToExtent(extent, toCell(key));
      if (!fitsPort(extent, screen, capacity)) break;
      fitting++;
    }
    excess = panels.length - fitting;
  }
  const reason = level === 'ok' ? null : tooMany && ratio <= 1 ? 'panels' : 'pixels';
  return {
    panels: panels.length, px, percent: toPercent(ratio), level, reason, excess, maxPanels: capacity.maxPanels, narrow,
  };
}

/** The automatic chains of a screen, or null when one panel is already more than a port carries. */
export function autoRouteData(screen: ScreenGrid & PanelRes, settings: RouteSettings, capacity: PortCapacity): PanelKey[][] | null {
  return autoRoute(screen, settings, (extent) => fitsPort(extent, screen, capacity));
}

export interface DataPlan {
  id: string;
  name: string;
  grid: ScreenGrid;
  routed: boolean;
  edited: boolean;
  startUnit: number | null;
  counted: boolean; // Planned with a capacity
  problem: 'panel-too-large' | null;
  chains: { panels: PanelKey[]; stored: PortRef | null; load: ChainLoad | null }[];
}

/**
 * The chains of one screen with their loads, before any port is given. It depends on the screen, its routing
 * and the capacity alone: memoize it on those.
 */
export function planScreenData(
  screen: DataScreen,
  routing: DataRouting | null | undefined,
  capacity: PortCapacity | null,
): DataPlan {
  let chains: { panels: PanelKey[]; port: PortRef | null }[] = [];
  let tooLarge = false;
  if (routing?.edited) chains = routing.chains;
  else if (routing && capacity) {
    const paths = autoRouteData(screen, routing.settings, capacity);
    tooLarge = paths === null;
    chains = (paths ?? []).map((panels) => ({ panels, port: null }));
  }
  return {
    id: screen.id,
    name: screen.screenName,
    grid: screen,
    routed: !!routing,
    edited: routing?.edited ?? false,
    startUnit: routing?.startUnit ?? null,
    counted: capacity !== null,
    problem: tooLarge ? 'panel-too-large' : null,
    chains: chains.map(({ panels, port }) => ({
      panels,
      stored: port,
      load: capacity ? getChainLoad(panels, screen, capacity) : null,
    })),
  };
}

// ---------- Ports and units ----------

interface UnitState {
  used: Set<number>;
  px: number;
}

interface Assigned {
  ports: (PortRef | null)[][];
  problems: (PortProblem | null)[][];
  unitCount: number;
}

/**
 * Gives every chain a port: first the stored ports of edited screens, then the screens with a chosen start
 * unit from that unit on, then the others, a screen on one unit when it fits one, else spread by whole chains.
 * Without `addUnits` chains that find no room stay without a port.
 */
function assignPorts(
  plans: readonly DataPlan[],
  capacity: PortCapacity,
  unitCount: number,
  addUnits: boolean,
): Assigned {
  const { slots, totalPx } = capacity;
  const emptyUnit = (): UnitState => ({ used: new Set(), px: 0 });
  const units = Array.from({ length: Math.max(1, unitCount) }, emptyUnit);
  const take = (unit: number, port: number, px: number): PortRef => {
    units[unit]!.used.add(port);
    units[unit]!.px += px;
    return { unit: unit + 1, port };
  };
  const place = (unit: number, px: number) => take(unit, slots.find((s) => !units[unit]!.used.has(s.port))!.port, px);
  // A single chain above the total of a unit still gets an empty one, where it shows as an overload
  const fits = (unit: UnitState, count: number, px: number) =>
    slots.length - unit.used.size >= count &&
    (totalPx === null || unit.px + px <= totalPx || (count === 1 && unit.used.size === 0));

  const problems: (PortProblem | null)[][] = [];
  const ports = plans.map((plan, s) => {
    problems[s] = plan.chains.map(() => null);
    return plan.chains.map(({ stored, load }, i): PortRef | null => {
      if (!stored) return null;
      const taken = units[stored.unit - 1]?.used.has(stored.port) ?? false;
      const problem = getPortProblem(stored, slots, units.length, taken);
      problems[s]![i] = problem;
      // No load in a stale plan; the stored port is still held
      return problem ? null : take(stored.unit - 1, stored.port, load?.px ?? 0);
    });
  });

  type Pending = { i: number; px: number }[];
  // The chains of each screen without a port yet
  const open: Pending[] = plans.map((plan, s) =>
    plan.chains.flatMap((chain, i) => (ports[s]![i] ? [] : [{ i, px: chain.load?.px ?? 0 }])),
  );
  /** From unit `at` on; returns the chains that found no room. */
  const forward = (result: (PortRef | null)[], pending: Pending, at: number): Pending => {
    while (addUnits && units.length < at) units.push(emptyUnit());
    return pending.filter(({ i, px }) => {
      while (at < units.length && !fits(units[at]!, 1, px)) at++;
      if (at >= units.length && addUnits) at = units.push(emptyUnit()) - 1;
      if (at >= units.length) return true;
      result[i] = place(at, px);
      return false;
    });
  };

  plans.forEach(({ startUnit }, s) => {
    if (startUnit === null || startUnit < 1 || open[s]!.length === 0) return;
    if (addUnits || startUnit <= units.length) open[s] = forward(ports[s]!, open[s]!, startUnit - 1);
  });

  open.forEach((pending, s) => {
    if (pending.length === 0) return;
    const result = ports[s]!;
    const sum = pending.reduce((total, chain) => total + chain.px, 0);
    let whole = units.findIndex((unit) => fits(unit, pending.length, sum));
    if (whole < 0 && addUnits && pending.length <= slots.length && (totalPx === null || sum <= totalPx)) {
      whole = units.push(emptyUnit()) - 1;
    }
    if (whole >= 0) {
      for (const { i, px } of pending) result[i] = place(whole, px);
      return;
    }
    // Past the last unit: any earlier one with room is better than no port
    for (const { i, px } of forward(result, pending, 0)) {
      const unit = units.findIndex((u) => fits(u, 1, px));
      if (unit >= 0) result[i] = place(unit, px);
    }
  });
  return { ports, problems, unitCount: units.length };
}

export interface ResolvedDataChain {
  panels: PanelKey[];
  port: PortRef | null;        // null: no room for it in the units
  stored: PortRef | null;      // The port saved with an edited plan
  problem: PortProblem | null; // Set when `port` is not the stored one: the cables are plugged by the stored numbers
  backup: number | null;       // Number of the backup port
  load: ChainLoad | null;      // null while the controller gives no limit
}

export interface DataScreenResult {
  id: string;
  name: string;
  routed: boolean;
  edited: boolean;
  /** `stale-plan`: planned without the capacity it is assigned with, so without loads. Plan the screen again. */
  problem: 'panel-too-large' | 'stale-plan' | null;
  chains: ResolvedDataChain[];
  /** Present panels that reach no port; empty for a screen that is not routed or without a result. */
  unconnected: PanelKey[];
  startUnit: number | null;
  /** The chosen start unit is not there, or has no room for the first chain. */
  startProblem: 'no-unit' | 'full' | null;
}

export interface UnitScreen {
  id: string;
  name: string;
  first: number; // 1-based positions of the screen's chains on this unit
  last: number;
  count: number;
  total: number; // All chains of the screen
}

export interface UnitResult {
  unit: number;
  used: number;           // Ports, or pairs with backup
  slots: number;
  freePorts: number[];    // Main ports
  px: number;
  totalPx: number | null;
  percent: number | null;
  level: LoadLevel;
  screens: UnitScreen[];
  chainsToMove: number;   // Chains to take off so the pixels fit the unit
  pxAfterMove: number;
}

export interface DataCabling {
  capacity: PortCapacity | null;
  problem: CapacityProblem | null;
  screens: DataScreenResult[]; // One per screen given, in the same order
  units: UnitResult[];         // Empty without a capacity
  unverified: Unverified[];    // Of the capacity and of the chains as they are
}

function getUnits(screens: readonly DataScreenResult[], capacity: PortCapacity, unitCount: number): UnitResult[] {
  const units = Array.from({ length: unitCount }, () => ({
    screens: [] as UnitScreen[],
    chains: [] as { port: number; px: number }[],
  }));
  for (const screen of screens) {
    screen.chains.forEach(({ port, load }, i) => {
      if (!port) return;
      const unit = units[port.unit - 1]!;
      unit.chains.push({ port: port.port, px: load?.px ?? 0 });
      let entry = unit.screens.at(-1);
      if (entry?.id !== screen.id) {
        entry = { id: screen.id, name: screen.name, first: i + 1, last: i + 1, count: 0, total: screen.chains.length };
        unit.screens.push(entry);
      }
      entry.last = i + 1;
      entry.count++;
    });
  }
  const { totalPx, slots } = capacity;
  return units.map(({ screens: onUnit, chains }, index) => {
    const taken = new Set(chains.map((chain) => chain.port));
    const px = chains.reduce((sum, chain) => sum + chain.px, 0);
    let chainsToMove = 0;
    let pxAfterMove = px;
    // Highest ports first: they are the last ones filled
    if (totalPx !== null && px > totalPx) {
      for (const chain of [...chains].sort((a, b) => b.port - a.port)) {
        if (pxAfterMove <= totalPx) break;
        pxAfterMove -= chain.px;
        chainsToMove++;
      }
    }
    return {
      unit: index + 1,
      used: chains.length,
      slots: slots.length,
      freePorts: slots.map((slot) => slot.port).filter((port) => !taken.has(port)),
      px,
      totalPx,
      percent: totalPx === null ? null : toPercent(px / totalPx),
      level: totalPx === null ? 'ok' : getLevel(px / totalPx),
      screens: onUnit,
      chainsToMove,
      pxAfterMove,
    };
  });
}

/**
 * The ports and units of the project from the plans of its screens (all with the same capacity). Cheap next to
 * the plans. With `addUnits` units are added as the chains need them, the way "Auto route" does.
 */
export function assignData(
  plans: readonly DataPlan[],
  { capacity, problem }: CapacityResult,
  unitCount: number,
  addUnits = false,
): DataCabling {
  const assigned = capacity ? assignPorts(plans, capacity, unitCount, addUnits) : null;
  const backups = new Map(capacity?.slots.map((slot) => [slot.port, slot.backup]));
  let narrow = false;

  const screens = plans.map((plan, s): DataScreenResult => {
    const chains = plan.chains.map(({ panels, stored, load }, i): ResolvedDataChain => {
      // Without a capacity there is nothing to assign, and the stored ports stay as they are
      const port = assigned ? assigned.ports[s]![i]! : stored;
      const changed = !!assigned && !!stored && (port?.unit !== stored.unit || port.port !== stored.port);
      narrow ||= load?.narrow ?? false;
      return {
        panels,
        port,
        stored,
        problem: changed ? assigned.problems[s]![i]! : null,
        backup: port ? (backups.get(port.port) ?? null) : null,
        load,
      };
    });
    const stale = !!capacity && plan.routed && !plan.counted;
    const screenProblem = stale ? 'stale-plan' : plan.problem;
    let unconnected: PanelKey[] = [];
    // Automatic chains hold every present panel, so there is nothing to look for while each has a port
    const complete = !plan.edited && !screenProblem && chains.every((chain) => chain.port);
    if (plan.routed && capacity && !complete) {
      unconnected = getUnfedPanels(plan.grid, chains.filter((chain) => chain.port));
    }

    let startProblem: DataScreenResult['startProblem'] = null;
    if (assigned && plan.routed && plan.startUnit !== null) {
      // A stored port decides for its chain, the start unit places the others
      const first = chains.find((chain) => !chain.stored);
      if (plan.startUnit < 1 || plan.startUnit > assigned.unitCount) startProblem = 'no-unit';
      else if (first && first.port?.unit !== plan.startUnit) startProblem = 'full';
    }
    const { id, name, routed, edited, startUnit } = plan;
    return { id, name, routed, edited, problem: screenProblem, chains, unconnected, startUnit, startProblem };
  });

  const unverified: Unverified[] = [...(capacity?.unverified ?? [])];
  if (narrow) unverified.push('narrow-load');
  return {
    capacity,
    problem,
    screens,
    units: capacity && assigned ? getUnits(screens, capacity, assigned.unitCount) : [],
    unverified,
  };
}

/** The signal wiring of the whole project. Automatic chains are computed here, edited ones are taken as stored. */
export function resolveDataCabling(
  screens: readonly DataScreen[],
  cabling: Pick<CablingSetup, 'controller' | 'screens'>,
  { addUnits = false }: { addUnits?: boolean } = {},
): DataCabling {
  const result = getCapacity(cabling.controller);
  const plans = screens.map((screen) => planScreenData(screen, cabling.screens[screen.id]?.data, result.capacity));
  return assignData(plans, result, cabling.controller.units, addUnits);
}

/** Units the routed screens need. "Auto route" raises `controller.units` to this, it never lowers it. */
export function getUnitsNeeded(screens: readonly DataScreen[], cabling: Pick<CablingSetup, 'controller' | 'screens'>): number {
  const pinned = screens.flatMap((screen) => {
    const data = cabling.screens[screen.id]?.data;
    return data?.edited ? data.chains.map((chain) => chain.port?.unit ?? 1) : [];
  });
  const controller = { ...cabling.controller, units: pinned.reduce((max, unit) => Math.max(max, unit), 1) };
  return Math.max(1, resolveDataCabling(screens, { ...cabling, controller }, { addUnits: true }).units.length);
}

/**
 * The routing of a screen as an edited plan with fixed port numbers. Stored numbers are kept, also ones that
 * cannot be used now; chains without one get the port they have. An automatic screen without chains (no result
 * yet) stays automatic. Changes go through `editData`, which calls this.
 */
export function toEditedData(routing: DataRouting, result: DataScreenResult): DataRouting {
  if (!routing.edited && result.chains.length === 0) return routing;
  const chains = routing.edited
    ? routing.chains.map((chain, i) => (chain.port ? chain : { ...chain, port: result.chains[i]?.port ?? null }))
    : result.chains.map(({ panels, port }) => ({ panels: [...panels], port }));
  return { ...routing, edited: true, chains };
}

/** Takes the ports the chains have now as their plan, after the user has seen which numbers changed. */
export function acceptPorts(routing: DataRouting, result: DataScreenResult): DataRouting {
  if (!routing.edited) return routing;
  return {
    ...routing,
    chains: routing.chains.map((chain, i) => (result.chains[i]?.problem ? { ...chain, port: result.chains[i]!.port } : chain)),
  };
}
