// Data chains: their load, automatic routing and the ports and units of the whole project. Pure.
import type { CablingSetup, DataChain, DataRouting, PanelKey, PortRef, RouteSettings } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { getCapacity, type CapacityProblem, type PortCapacity } from './controllers';
import { EMPTY_EXTENT, addToExtent, getExtent, getPresentPanels, getRectanglePanels, toCell, type Extent, type ScreenGrid } from './grid';
import { getLevel, toPercent, type LoadLevel } from './load';
import { autoRoute } from './route';

export type DataScreen = ScreenGrid & Pick<PatternConfig, 'id' | 'screenName' | 'panelResX' | 'panelResY'>;
type PanelRes = Pick<PatternConfig, 'panelResX' | 'panelResY'>;

function getCountedPx(extent: Extent, screen: PanelRes, capacity: PortCapacity): number {
  const panels = capacity.countsRectangle ? getRectanglePanels(extent) : extent.count;
  return panels * screen.panelResX * screen.panelResY;
}

/** Whether a chain of this extent stays within one port. */
export function fitsPort(extent: Extent, screen: PanelRes, capacity: PortCapacity): boolean {
  if (capacity.maxPanels !== null && extent.count > capacity.maxPanels) return false;
  return getCountedPx(extent, screen, capacity) <= capacity.portPx;
}

export interface ChainLoad {
  panels: number;
  px: number;          // As the controller counts it
  percent: number;     // Of the pixels of a port
  level: LoadLevel;
  reason: 'pixels' | 'panels' | null; // Why it is not ok
  excess: number;      // Panels at the end of the chain that do not fit
}

export function getChainLoad(panels: readonly PanelKey[], screen: PanelRes, capacity: PortCapacity): ChainLoad {
  const px = getCountedPx(getExtent(panels), screen, capacity);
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
  return { panels: panels.length, px, percent: toPercent(ratio), level, reason, excess };
}

/** The automatic chains of a screen, or null when one panel is already more than a port carries. */
export function autoRouteData(screen: ScreenGrid & PanelRes, settings: RouteSettings, capacity: PortCapacity): PanelKey[][] | null {
  return autoRoute(screen, settings, (extent) => fitsPort(extent, screen, capacity));
}

// ---------- Ports and units ----------

interface ScreenPlan {
  startUnit: number | null;
  chains: { px: number; pin: PortRef | null }[];
}

interface UnitState {
  used: Set<number>;
  px: number;
}

/**
 * Gives every chain a port. Pinned ports of edited screens are taken first. Then screen by screen: a screen
 * stays on one unit when it fits one, a larger one is spread by whole chains. Last, a screen with a chosen
 * start unit moves there, so the others stay where they were. Without `addUnits` chains that find no room
 * stay without a port.
 */
function assignPorts(
  plans: readonly ScreenPlan[],
  capacity: PortCapacity,
  unitCount: number,
  addUnits: boolean,
): { ports: (PortRef | null)[][]; unitCount: number } {
  const { slots, totalPx } = capacity;
  const emptyUnit = (): UnitState => ({ used: new Set(), px: 0 });
  const units = Array.from({ length: Math.max(1, unitCount) }, emptyUnit);
  const mains = new Set(slots.map((slot) => slot.port));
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

  const ports = plans.map((plan) =>
    plan.chains.map(({ pin, px }) => {
      const unit = pin ? units[pin.unit - 1] : undefined;
      if (!pin || !unit || !mains.has(pin.port) || unit.used.has(pin.port)) return null;
      return take(pin.unit - 1, pin.port, px);
    }),
  );

  type Pending = { i: number; px: number }[];
  const spread = (result: (PortRef | null)[], pending: Pending, start: number) => {
    let at = start;
    while (addUnits && units.length < at) units.push(emptyUnit());
    for (const { i, px } of pending) {
      while (at < units.length && !fits(units[at]!, 1, px)) at++;
      if (at >= units.length && addUnits) at = units.push(emptyUnit()) - 1;
      // Past the last unit: any earlier one with room is better than no port
      const target = at < units.length ? at : units.findIndex((unit) => fits(unit, 1, px));
      if (target >= 0) result[i] = place(target, px);
    }
  };

  // The chains of each screen without a pinned port
  const open: Pending[] = plans.map((plan, s) =>
    plan.chains.flatMap((chain, i) => (ports[s]![i] ? [] : [{ i, px: chain.px }])),
  );

  open.forEach((pending, s) => {
    if (pending.length === 0) return;
    const sum = pending.reduce((total, chain) => total + chain.px, 0);
    let whole = units.findIndex((unit) => fits(unit, pending.length, sum));
    if (whole < 0 && addUnits && pending.length <= slots.length && (totalPx === null || sum <= totalPx)) {
      whole = units.push(emptyUnit()) - 1;
    }
    if (whole >= 0) for (const { i, px } of pending) ports[s]![i] = place(whole, px);
    else spread(ports[s]!, pending, 0);
  });

  open.forEach((pending, s) => {
    const { startUnit } = plans[s]!;
    if (startUnit === null || pending.length === 0) return;
    const result = ports[s]!;
    for (const { i, px } of pending) {
      const ref = result[i];
      if (!ref) continue;
      units[ref.unit - 1]!.used.delete(ref.port);
      units[ref.unit - 1]!.px -= px;
      result[i] = null;
    }
    spread(result, pending, startUnit - 1);
  });
  return { ports, unitCount: units.length };
}

export interface ResolvedDataChain {
  panels: PanelKey[];
  port: PortRef | null;   // null: no room for it in the units
  backup: number | null;  // Number of the backup port
  load: ChainLoad | null; // null while the controller gives no limit
}

export interface DataScreenResult {
  id: string;
  name: string;
  routed: boolean;
  edited: boolean;
  problem: 'panel-too-large' | null;
  chains: ResolvedDataChain[];
  /** Present panels that reach no port; empty for a screen that is not routed or without a result. */
  unconnected: PanelKey[];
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
}

function getUnits(screens: readonly DataScreenResult[], capacity: PortCapacity, unitCount: number): UnitResult[] {
  return Array.from({ length: unitCount }, (_, index) => {
    const unit = index + 1;
    const onUnit: UnitScreen[] = [];
    const chains: { port: number; px: number }[] = [];
    for (const screen of screens) {
      const positions = screen.chains.flatMap((chain, i) => (chain.port?.unit === unit ? [i + 1] : []));
      if (positions.length === 0) continue;
      onUnit.push({
        id: screen.id, name: screen.name, first: positions[0]!, last: positions.at(-1)!,
        count: positions.length, total: screen.chains.length,
      });
      for (const chain of screen.chains) {
        if (chain.port?.unit === unit) chains.push({ port: chain.port.port, px: chain.load?.px ?? 0 });
      }
    }
    const taken = new Set(chains.map((chain) => chain.port));
    const px = chains.reduce((sum, chain) => sum + chain.px, 0);
    const { totalPx } = capacity;
    let chainsToMove = 0;
    let pxAfterMove = px;
    // Highest ports first: they are the last ones filled
    for (const chain of [...chains].sort((a, b) => b.port - a.port)) {
      if (totalPx === null || pxAfterMove <= totalPx) break;
      pxAfterMove -= chain.px;
      chainsToMove++;
    }
    return {
      unit,
      used: chains.length,
      slots: capacity.slots.length,
      freePorts: capacity.slots.map((slot) => slot.port).filter((port) => !taken.has(port)),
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
 * The signal wiring of the whole project. Automatic chains are computed here, edited ones are taken as stored.
 * With `addUnits` units are added as the chains need them, the way "Auto route" does.
 */
export function resolveDataCabling(
  screens: readonly DataScreen[],
  cabling: Pick<CablingSetup, 'controller' | 'screens'>,
  { addUnits = false }: { addUnits?: boolean } = {},
): DataCabling {
  const { capacity, problem } = getCapacity(cabling.controller);

  const planned = screens.map((screen) => {
    const routing: DataRouting | null = cabling.screens[screen.id]?.data ?? null;
    let chains: DataChain[] = [];
    let tooLarge = false;
    if (routing?.edited) chains = routing.chains;
    else if (routing && capacity) {
      const paths = autoRouteData(screen, routing.settings, capacity);
      tooLarge = paths === null;
      chains = (paths ?? []).map((panels) => ({ panels, port: null }));
    }
    const loads = chains.map((chain) => (capacity ? getChainLoad(chain.panels, screen, capacity) : null));
    return { screen, routing, chains, loads, tooLarge };
  });

  const assigned = capacity
    ? assignPorts(
        planned.map(({ routing, chains, loads }) => ({
          startUnit: routing?.startUnit ?? null,
          chains: chains.map((chain, i) => ({ px: loads[i]!.px, pin: chain.port })),
        })),
        capacity,
        cabling.controller.units,
        addUnits,
      )
    : null;

  const results = planned.map(({ screen, routing, chains, loads, tooLarge }, s): DataScreenResult => {
    const resolved = chains.map((chain, i): ResolvedDataChain => {
      // Without a capacity there is nothing to assign, and the stored ports stay as they are
      const port = assigned ? assigned.ports[s]![i]! : chain.port;
      const backup = port ? (capacity?.slots.find((slot) => slot.port === port.port)?.backup ?? null) : null;
      return { panels: chain.panels, port, backup, load: loads[i]! };
    });
    let unconnected: PanelKey[] = [];
    if (routing && capacity) {
      const fed = new Set(resolved.flatMap((chain) => (chain.port ? chain.panels : [])));
      unconnected = [...getPresentPanels(screen)].filter((key) => !fed.has(key));
    }
    return {
      id: screen.id,
      name: screen.screenName,
      routed: routing !== null,
      edited: routing?.edited ?? false,
      problem: tooLarge ? 'panel-too-large' : null,
      chains: resolved,
      unconnected,
    };
  });

  return {
    capacity,
    problem,
    screens: results,
    units: capacity && assigned ? getUnits(results, capacity, assigned.unitCount) : [],
  };
}

/** Units the routed screens need. "Auto route" raises `controller.units` to this, it never lowers it. */
export function getUnitsNeeded(screens: readonly DataScreen[], cabling: Pick<CablingSetup, 'controller' | 'screens'>): number {
  const pinned = screens.flatMap((screen) => {
    const data = cabling.screens[screen.id]?.data;
    return data?.edited ? data.chains.map((chain) => chain.port?.unit ?? 1) : [];
  });
  const controller = { ...cabling.controller, units: Math.max(1, ...pinned) };
  return Math.max(1, resolveDataCabling(screens, { ...cabling, controller }, { addUnits: true }).units.length);
}

/**
 * The routing of a screen as an edited plan with the ports it has now, the start of every change by hand:
 * the numbers then stay whatever happens to other chains.
 */
export function toEditedData(routing: DataRouting, result: DataScreenResult): DataRouting {
  return { ...routing, edited: true, chains: result.chains.map(({ panels, port }) => ({ panels: [...panels], port })) };
}
