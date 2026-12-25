// The one way to change a plan: `editData` and `editPower`. A chain that has a port or a phase in a hand-made
// plan must keep it, so each change is applied between two passes that write those numbers into the plan. Pure.
import type { CablingSetup, DataChain, DataRouting, PowerChain, PowerRouting } from '../../types/cabling';
import { resolveDataCabling, toEditedData, type DataCabling, type DataScreen, type DataScreenResult } from './data';
import { getStoredPorts, type ProjectPorts } from './edit';
import { resolveProjectPower, toEditedPower, type PowerScreen, type ProjectPower } from './power';

export type DataSetup = Pick<CablingSetup, 'controller' | 'screens'>;
export type PowerSetup = Pick<CablingSetup, 'supply' | 'screens'>;

// ---------- Data ----------

function withData<S extends Pick<CablingSetup, 'screens'>>(setup: S, id: string, data: DataRouting): S {
  return { ...setup, screens: { ...setup.screens, [id]: { ...setup.screens[id]!, data } } };
}

/** Writes the port of every chain of a hand-made plan that has none into the plan. */
function pinData(screens: readonly DataScreen[], cabling: DataSetup): { cabling: DataSetup; result: DataCabling } {
  let next = cabling;
  let result = resolveDataCabling(screens, next);
  // Pins move automatic screens, which can free a place for one more chain: repeated until nothing is left to pin
  for (;;) {
    let changed = false;
    for (const screen of result.screens) {
      const routing = next.screens[screen.id]?.data;
      if (!routing?.edited || !routing.chains.some((chain, i) => !chain.port && screen.chains[i]?.port)) continue;
      next = withData(next, screen.id, toEditedData(routing, screen));
      changed = true;
    }
    if (!changed) return { cabling: next, result };
    result = resolveDataCabling(screens, next);
  }
}

export type DataEdit =
  /** Chains of one screen drawn, shortened, deleted or moved by hand. Return null to refuse. */
  | { id: string; chains: (chains: DataChain[], ports: ProjectPorts) => readonly DataChain[] | null }
  /** Anything else: settings, units, accepted ports, changed screens. `change` gets the pinned cabling. */
  | { change?: (cabling: DataSetup) => DataSetup; screens?: readonly DataScreen[] };

/**
 * Applies a change of the signal wiring and returns the cabling to store. `screens` are those of before the
 * change; give the new ones in the edit when a screen itself changed (reconcile its routing in `change`).
 */
export function editData(screens: readonly DataScreen[], cabling: DataSetup, edit: DataEdit): DataSetup {
  const before = pinData(screens, cabling);
  if (!('chains' in edit)) {
    const changed = edit.change ? edit.change(before.cabling) : before.cabling;
    return pinData(edit.screens ?? screens, changed).cabling;
  }
  const { id } = edit;
  const routing = before.cabling.screens[id]?.data;
  const screen = before.result.screens.find((s) => s.id === id);
  if (!routing || !screen) return before.cabling;
  const hand = toEditedData(routing, screen);
  const chains = edit.chains(hand.edited ? hand.chains : [], {
    slots: before.result.capacity?.slots ?? [],
    units: before.result.units.length,
    held: getStoredPorts(screens, before.cabling, id),
  });
  // Nothing drawn on a screen without a result: it stays automatic
  if (!chains || (!hand.edited && chains.length === 0)) return before.cabling;
  return pinData(screens, withData(before.cabling, id, { ...routing, edited: true, chains: [...chains] })).cabling;
}

export interface ScreenMove {
  cabling: DataSetup;
  problem: 'no-unit' | 'ports' | 'pixels' | null; // Set when nothing was moved
  needed: number; // Chains that had to move
  free: number;   // Ports of the unit free for them
}

/**
 * The start unit chosen for a screen, null for automatic. An automatic screen is placed by its start unit; all
 * chains of a hand-made one move to new free ports of that unit, or none does.
 */
export function moveScreenToUnit(
  screens: readonly DataScreen[],
  cabling: DataSetup,
  id: string,
  unit: number | null,
): ScreenMove {
  const before = pinData(screens, cabling);
  const unmoved = { cabling: before.cabling, problem: null, needed: 0, free: 0 } satisfies ScreenMove;
  const routing = before.cabling.screens[id]?.data;
  const screen: DataScreenResult | undefined = before.result.screens.find((s) => s.id === id);
  if (!routing || !screen) return unmoved;

  let chains = routing.chains;
  let counts = { needed: 0, free: 0 };
  if (routing.edited && unit !== null && before.result.capacity) {
    const target = before.result.units[unit - 1];
    if (!target) return { ...unmoved, problem: 'no-unit' };
    const stays = screen.chains.map((chain) => chain.port?.unit === unit && !chain.problem);
    const moving = screen.chains.filter((_, i) => !stays[i]);
    // Chains with a port problem may be shown on this unit already: their places are free for the move
    const shown = moving.filter((chain) => chain.port?.unit === unit);
    const held = getStoredPorts(screens, before.cabling, id);
    const free = [...target.freePorts, ...shown.map((chain) => chain.port!.port)]
      .filter((port) => !held.some((p) => p.unit === unit && p.port === port))
      .sort((a, b) => a - b);
    counts = { needed: moving.length, free: free.length };
    if (moving.length > free.length) return { ...unmoved, ...counts, problem: 'ports' };
    const sumPx = (chains: typeof moving) => chains.reduce((sum, chain) => sum + (chain.load?.px ?? 0), 0);
    const px = target.px - sumPx(shown) + sumPx(moving);
    // A single chain above the total of a unit is shown as an overload, the same as in automatic placing
    const alone = moving.length === 1 && target.used === shown.length;
    if (moving.length > 0 && !alone && target.totalPx !== null && px > target.totalPx) {
      return { ...unmoved, ...counts, problem: 'pixels' };
    }
    let next = 0;
    chains = routing.chains.map((chain, i) => (stays[i] ? chain : { ...chain, port: { unit, port: free[next++]! } }));
  }
  const data = { ...routing, startUnit: unit, chains };
  return { cabling: pinData(screens, withData(before.cabling, id, data)).cabling, problem: null, ...counts };
}

// ---------- Power ----------

function withPower<S extends Pick<CablingSetup, 'screens'>>(setup: S, id: string, power: PowerRouting): S {
  return { ...setup, screens: { ...setup.screens, [id]: { ...setup.screens[id]!, power } } };
}

/** Writes the circuit number and phase of every chain of a hand-made plan that has none into the plan. */
function pinPower(screens: readonly PowerScreen[], cabling: PowerSetup): { cabling: PowerSetup; result: ProjectPower } {
  const result = resolveProjectPower(screens, cabling);
  let next = cabling;
  for (const screen of result.screens) {
    const routing = next.screens[screen.id]?.power;
    const open = routing?.edited && routing.chains.some((chain, i) =>
      (chain.circuit === null && screen.chains[i]?.circuit != null) ||
      (chain.phase === null && screen.chains[i]?.phase != null));
    if (routing && open) next = withPower(next, screen.id, toEditedPower(routing, screen));
  }
  // Pinned phases are counted first, but they are the ones each chain has: no second pass is needed for them
  return { cabling: next, result: next === cabling ? result : resolveProjectPower(screens, next) };
}

export type PowerEdit =
  /** Circuits of one screen drawn, shortened, deleted or given a phase by hand. Return null to refuse. */
  | { id: string; chains: (chains: PowerChain[]) => readonly PowerChain[] | null }
  /** Anything else: supply, panel data, changed screens. `change` gets the pinned cabling. */
  | { change?: (cabling: PowerSetup) => PowerSetup; screens?: readonly PowerScreen[] };

/** The same as `editData`, for circuit numbers and phases. */
export function editPower(screens: readonly PowerScreen[], cabling: PowerSetup, edit: PowerEdit): PowerSetup {
  const before = pinPower(screens, cabling);
  if (!('chains' in edit)) {
    const changed = edit.change ? edit.change(before.cabling) : before.cabling;
    return pinPower(edit.screens ?? screens, changed).cabling;
  }
  const { id } = edit;
  const routing = before.cabling.screens[id]?.power;
  const screen = before.result.screens.find((s) => s.id === id);
  if (!routing || !screen) return before.cabling;
  const hand = toEditedPower(routing, screen);
  const chains = edit.chains(hand.edited ? hand.chains : []);
  if (!chains || (!hand.edited && chains.length === 0)) return before.cabling;
  return pinPower(screens, withPower(before.cabling, id, { ...routing, edited: true, chains: [...chains] })).cabling;
}
