/**
 * The cabling part of the project (pure). Every change of the wiring goes through `editData` or `editPower`, so
 * hand-made plans keep their ports, circuit numbers and phases. An edit that is refused or changes nothing
 * returns the same state, so it makes no step of the history.
 */
import { editData, editPower, moveScreenToUnit, type DataSetup, type PowerSetup } from '../lib/cabling/changes';
import { setControllerModel } from '../lib/cabling/controllers';
import { acceptPorts, getUnitsNeeded, resolveDataCabling } from '../lib/cabling/data';
import { createDataRouting, createPowerRouting, createScreenCabling } from '../lib/cabling/defaults';
import { deleteChain, drawChain, moveChainToPort, moveChainToUnit, reconcileRouting, type ProjectPorts } from '../lib/cabling/edit';
import { getPresentMask, isPresent } from '../lib/cabling/grid';
import type { AddedCabling } from '../lib/cabling/addedNotice';
import { holdsNoCabling, holdsNoPlans, sameShared } from '../lib/cabling/newProject';
import { MAX_PORTS, MAX_UNITS } from '../lib/cabling/validate';
import type {
  CablingMode, CablingSetup, ControllerFamily, ControllerSetup, DataChain, PanelKey, PanelPower, PanelPowerPreset,
  PortRef, PowerChain, RouteSettings, ScreenCabling, SupplySetup,
} from '../types/cabling';
import type { PatternConfig } from '../types/pattern';

export interface CablingState {
  patterns: readonly PatternConfig[];
  cabling: CablingSetup;
}

export type ControllerPatch = Partial<
  Pick<ControllerSetup, 'frameRate' | 'bitDepth' | 'lowLatency' | 'backup' | 'portPx' | 'units'>
> & { custom?: Partial<ControllerSetup['custom']> };

/** `id` is that of the screen, `index` that of a chain in the screen's result. */
export type CablingAction =
  | { type: 'cabling/model'; family: ControllerFamily | null; device: string | null }
  | { type: 'cabling/controller'; patch: ControllerPatch }
  | { type: 'cabling/supply'; patch: Partial<SupplySetup> }
  | { type: 'cabling/panelPower'; id: string; patch: Partial<Omit<PanelPower, 'preset'>> }
  | { type: 'cabling/panelPreset'; id: string; preset: PanelPowerPreset }
  /** Escape in a field of the panel: the data as it was, the name of the preset included. */
  | { type: 'cabling/panelRestore'; id: string; panelPower: PanelPower }
  | { type: 'cabling/makerFigure'; id: string; on: boolean }
  | { type: 'cabling/routing'; mode: CablingMode; id: string; patch: Partial<RouteSettings> }
  /** Draws all chains of the screen again; for data it also adds the units they need. */
  | { type: 'cabling/autoRoute'; mode: CablingMode; id: string }
  /** Back to "not routed". */
  | { type: 'cabling/clear'; mode: CablingMode; id: string }
  /** `index` null draws a new chain. */
  | { type: 'cabling/drawChain'; mode: CablingMode; id: string; index: number | null; path: readonly PanelKey[] }
  | { type: 'cabling/deleteChain'; mode: CablingMode; id: string; index: number }
  | { type: 'cabling/movePort'; id: string; index: number; port: PortRef }
  | { type: 'cabling/moveToUnit'; id: string; index: number; unit: number }
  | { type: 'cabling/phase'; id: string; index: number; phase: 0 | 1 | 2 }
  /** null is automatic. */
  | { type: 'cabling/startUnit'; id: string; unit: number | null }
  /** A new unit and the screen on it, as one step. */
  | { type: 'cabling/moveToNewUnit'; id: string }
  /** Takes the ports the chains have now as the plan, after the changes were shown. */
  | { type: 'cabling/acceptPorts'; id: string };

export function getScreenCabling(cabling: CablingSetup, id: string): ScreenCabling {
  return cabling.screens[id] ?? createScreenCabling();
}

/** `setup` with changed fields of one screen; a screen without an entry gets one. */
function withScreen<S extends Pick<CablingSetup, 'screens'>>(setup: S, id: string, patch: Partial<ScreenCabling>): S {
  const screen = { ...(setup.screens[id] ?? createScreenCabling()), ...patch };
  return { ...setup, screens: { ...setup.screens, [id]: screen } };
}

/** Whether a patch changes any of the fields it names. */
const differs = <T extends object>(current: T, patch: Partial<T>): boolean =>
  (Object.keys(patch) as (keyof T)[]).some((key) => patch[key] !== current[key]);

const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((v, i) => v === b[i]);

/** The result of a data or power edit put back into the whole setup; the same object when nothing changed. */
function patched(cabling: CablingSetup, next: DataSetup | PowerSetup): CablingSetup {
  const merged = { ...cabling, ...next };
  const same =
    merged.controller === cabling.controller && merged.supply === cabling.supply && merged.screens === cabling.screens;
  return same ? cabling : merged;
}

function merge<S extends CablingState>(state: S, next: DataSetup | PowerSetup): S {
  const cabling = patched(state.cabling, next);
  return cabling === state.cabling ? state : { ...state, cabling };
}

/** A chain drawn by hand may only hold present panels, each once. */
function isDrawable(path: readonly PanelKey[], screen: PatternConfig): boolean {
  const mask = getPresentMask(screen);
  return new Set(path).size === path.length && path.every((key) => isPresent(key, screen, mask));
}

/**
 * Runs a change of the data chains of one screen. `change` returns null to refuse; a screen that is not routed
 * gets an empty hand-made routing first, which a refusal drops again.
 */
function editDataChains<S extends CablingState>(
  state: S,
  id: string,
  change: (chains: DataChain[], ports: ProjectPorts) => readonly DataChain[] | null,
): S {
  const routed = getScreenCabling(state.cabling, id).data
    ? state.cabling
    : withScreen(state.cabling, id, { data: createDataRouting({ edited: true }) });
  let done = false;
  const next = editData(state.patterns, routed, {
    id,
    chains: (chains, ports) => {
      const changed = change(chains, ports);
      done = changed !== null;
      return changed;
    },
  });
  // Nothing drawn on a screen without a result leaves the plan as it was
  return done && next.screens[id]?.data?.edited ? merge(state, next) : state;
}

function editPowerChains<S extends CablingState>(
  state: S,
  id: string,
  change: (chains: PowerChain[]) => readonly PowerChain[] | null,
): S {
  const routed = getScreenCabling(state.cabling, id).power
    ? state.cabling
    : withScreen(state.cabling, id, { power: createPowerRouting({ edited: true }) });
  let done = false;
  const next = editPower(state.patterns, routed, {
    id,
    chains: (chains) => {
      const changed = change(chains);
      done = changed !== null;
      return changed;
    },
  });
  return done && next.screens[id]?.power?.edited ? merge(state, next) : state;
}

/** Null to refuse a drawing: no panels for a new chain, a chain that is not there, or the path it already has. */
function draw<C extends DataChain | PowerChain>(
  chains: C[],
  index: number | null,
  path: readonly PanelKey[],
  created: Omit<C, 'panels'>,
): C[] | null {
  if (index === null) return path.length === 0 ? null : drawChain(chains, null, path, created).chains;
  const current = chains[index];
  if (!current || sameList(current.panels, path)) return null;
  return drawChain(chains, index, path, created).chains;
}

const isUnit = (unit: number) => Number.isInteger(unit) && unit >= 1 && unit <= MAX_UNITS;

function isControllerValid({ frameRate, units, portPx, custom }: ControllerSetup): boolean {
  return (
    frameRate > 0 &&
    isUnit(units) &&
    (portPx === null || portPx > 0) &&
    Number.isInteger(custom.ports) && custom.ports >= 1 && custom.ports <= MAX_PORTS &&
    (custom.totalPx === null || custom.totalPx > 0)
  );
}

function setController<S extends CablingState>(state: S, controller: ControllerSetup): S {
  return merge(state, editData(state.patterns, state.cabling, { change: (setup) => ({ ...setup, controller }) }));
}

/** A change of one screen's power data or settings; circuit numbers and phases of hand-made plans stay. */
function setPowerScreen<S extends CablingState>(state: S, id: string, patch: Partial<ScreenCabling>): S {
  return merge(state, editPower(state.patterns, state.cabling, { change: (setup) => withScreen(setup, id, patch) }));
}

function autoRouteData<S extends CablingState>(state: S, id: string): S {
  const { patterns, cabling } = state;
  const current = getScreenCabling(cabling, id).data;
  const automatic = !!current && !current.edited;
  const data = { ...(current ?? createDataRouting()), edited: false, chains: [] };
  const routed = automatic
    ? cabling
    : patched(cabling, editData(patterns, cabling, { change: (setup) => withScreen(setup, id, { data }) }));
  const units = Math.min(MAX_UNITS, getUnitsNeeded(patterns, routed));
  if (units <= routed.controller.units) return automatic ? state : merge(state, routed);
  return merge(
    state,
    patched(routed, editData(patterns, routed, {
      change: (setup) => ({ ...setup, controller: { ...setup.controller, units } }),
    })),
  );
}

export function cablingReducer<S extends CablingState>(state: S, action: CablingAction): S {
  const { patterns, cabling } = state;

  if (action.type === 'cabling/model') {
    const controller = setControllerModel(cabling.controller, action.family, action.device);
    const same = controller.family === cabling.controller.family && controller.device === cabling.controller.device;
    return same ? state : setController(state, controller);
  }
  if (action.type === 'cabling/controller') {
    const { custom, ...rest } = action.patch;
    const current = cabling.controller;
    if (!differs(current, rest) && !(custom && differs(current.custom, custom))) return state;
    const controller = { ...current, ...rest, custom: { ...current.custom, ...custom } };
    return isControllerValid(controller) ? setController(state, controller) : state;
  }
  if (action.type === 'cabling/supply') {
    if (!differs(cabling.supply, action.patch)) return state;
    return merge(
      state,
      editPower(patterns, cabling, { change: (setup) => ({ ...setup, supply: { ...setup.supply, ...action.patch } }) }),
    );
  }

  const { id } = action;
  const screen = patterns.find((p) => p.id === id);
  if (!screen) return state;
  const own = getScreenCabling(cabling, id);

  switch (action.type) {
    case 'cabling/panelPower': {
      if (!differs(own.panelPower, action.patch)) return state;
      // Values changed by hand are no longer those of the preset
      return setPowerScreen(state, id, { panelPower: { ...own.panelPower, ...action.patch, preset: '' } });
    }

    case 'cabling/panelPreset': {
      // Without the maximum power there is nothing to take over
      if (action.preset.power.maxW === null) return state;
      // A copy: a later change of the preset leaves the project as it is
      const panelPower: PanelPower = { ...action.preset.power, preset: action.preset.name };
      return differs(own.panelPower, panelPower) ? setPowerScreen(state, id, { panelPower }) : state;
    }

    case 'cabling/panelRestore':
      return differs(own.panelPower, action.panelPower)
        ? setPowerScreen(state, id, { panelPower: action.panelPower })
        : state;

    case 'cabling/makerFigure':
      return own.useMakerFigure === action.on ? state : setPowerScreen(state, id, { useMakerFigure: action.on });

    case 'cabling/routing': {
      if (action.mode === 'data') {
        const routing = own.data ?? createDataRouting();
        if (own.data && !differs(routing.settings, action.patch)) return state;
        const data = { ...routing, settings: { ...routing.settings, ...action.patch } };
        return merge(state, editData(patterns, cabling, { change: (setup) => withScreen(setup, id, { data }) }));
      }
      const routing = own.power ?? createPowerRouting();
      if (own.power && !differs(routing.settings, action.patch)) return state;
      return setPowerScreen(state, id, { power: { ...routing, settings: { ...routing.settings, ...action.patch } } });
    }

    case 'cabling/autoRoute': {
      if (action.mode === 'data') return autoRouteData(state, id);
      if (own.power && !own.power.edited) return state;
      const power = { ...(own.power ?? createPowerRouting()), edited: false, chains: [] };
      return setPowerScreen(state, id, { power });
    }

    case 'cabling/clear':
      if (!own[action.mode]) return state;
      // The other screens keep their ports and numbers
      return action.mode === 'data'
        ? merge(state, editData(patterns, cabling, { change: (setup) => withScreen(setup, id, { data: null }) }))
        : setPowerScreen(state, id, { power: null });

    case 'cabling/drawChain': {
      const { index, path } = action;
      if (!isDrawable(path, screen)) return state;
      return action.mode === 'data'
        ? editDataChains(state, id, (chains) => draw(chains, index, path, { port: null }))
        : editPowerChains(state, id, (chains) => draw(chains, index, path, { circuit: null, phase: null }));
    }

    case 'cabling/deleteChain': {
      const change = <C extends DataChain | PowerChain>(chains: C[]) =>
        chains[action.index] ? deleteChain(chains, action.index) : null;
      return action.mode === 'data' ? editDataChains(state, id, change) : editPowerChains(state, id, change);
    }

    case 'cabling/movePort':
      if (!own.data) return state;
      return editDataChains(state, id, (chains, ports) => {
        const chain = chains[action.index];
        const { unit, port } = action.port;
        if (!chain || (chain.port?.unit === unit && chain.port.port === port)) return null;
        return moveChainToPort(chains, action.index, action.port, ports).chains;
      });

    case 'cabling/moveToUnit': {
      if (!own.data) return state;
      const freePorts = resolveDataCabling(patterns, cabling).units[action.unit - 1]?.freePorts ?? [];
      return editDataChains(state, id, (chains, ports) => {
        const chain = chains[action.index];
        if (!chain) return null;
        const moved = moveChainToUnit(chains, action.index, action.unit, freePorts, ports).chains;
        return moved?.[action.index]?.port === chain.port ? null : moved;
      });
    }

    case 'cabling/phase':
      if (!own.power || cabling.supply.phases !== 3) return state;
      return editPowerChains(state, id, (chains) => {
        const chain = chains[action.index];
        if (!chain || chain.phase === action.phase) return null;
        return chains.map((c, i) => (i === action.index ? { ...c, phase: action.phase } : c));
      });

    case 'cabling/startUnit': {
      const { unit } = action;
      if (!own.data || (unit !== null && !(isUnit(unit) && unit <= cabling.controller.units))) return state;
      const move = moveScreenToUnit(patterns, cabling, id, action.unit);
      if (move.problem) return state;
      // A hand-made plan can have this start unit already and still have chains elsewhere
      const data = move.cabling.screens[id]?.data;
      const unchanged =
        data?.startUnit === own.data.startUnit &&
        data.chains.every((chain, i) => {
          const before = own.data?.chains[i]?.port;
          return !before || (chain.port?.unit === before.unit && chain.port.port === before.port);
        });
      return unchanged ? state : merge(state, move.cabling);
    }

    case 'cabling/moveToNewUnit': {
      const unit = cabling.controller.units + 1;
      if (!own.data || !isUnit(unit)) return state;
      const grown = patched(
        cabling,
        editData(patterns, cabling, {
          change: (setup) => ({ ...setup, controller: { ...setup.controller, units: unit } }),
        }),
      );
      const move = moveScreenToUnit(patterns, grown, id, unit);
      return move.problem ? state : merge(state, patched(grown, move.cabling));
    }

    case 'cabling/acceptPorts': {
      const result = resolveDataCabling(patterns, cabling).screens.find((s) => s.id === id);
      if (!own.data?.edited || !result?.chains.some((chain) => chain.problem)) return state;
      return merge(
        state,
        editData(patterns, cabling, {
          change: (setup) => withScreen(setup, id, { data: acceptPorts(setup.screens[id]!.data!, result) }),
        }),
      );
    }
  }
}

// ---------- Changes of the screens ----------

/** The fields of a screen that its chains, ports and loads depend on. */
const changesWiring = (a: PatternConfig, b: PatternConfig) =>
  a.id !== b.id ||
  a.cols !== b.cols ||
  a.rows !== b.rows ||
  a.panelResX !== b.panelResX ||
  a.panelResY !== b.panelResY ||
  a.removedPanels !== b.removedPanels;

/**
 * The cabling of a duplicate: the same paths and settings. Ports and phases of a hand-made plan are shared by the
 * whole project, so the copy gets its own.
 */
export function copyScreenCabling({ data, power, panelPower, useMakerFigure }: ScreenCabling): ScreenCabling {
  return {
    data: data && {
      ...data,
      settings: { ...data.settings },
      chains: data.chains.map(({ panels }) => ({ panels: [...panels], port: null })),
    },
    power: power && {
      ...power,
      settings: { ...power.settings },
      chains: power.chains.map((chain) => ({ ...chain, panels: [...chain.panels], phase: null })),
    },
    panelPower: { ...panelPower },
    useMakerFigure,
  };
}

/**
 * Whether an added project brings its controller and supply: it has cabling, and the current one has no plans and
 * nothing chosen to lose, being `asCreated` (new, and never opened, saved or changed in controller or supply) or
 * having the values the app comes with. The settings of this computer decide nothing.
 */
export const takesFileCabling = (current: CablingSetup, incoming: CablingSetup, asCreated: boolean): boolean =>
  holdsNoPlans(current) && (asCreated || holdsNoCabling(current)) && !holdsNoCabling(incoming);

/**
 * What becomes of the cabling of an added project. The added plans keep their ports and phases where they stay as
 * they were made: with the file's controller and supply, or with the same ones and no plans they could clash with.
 */
export function judgeAdded(own: CablingSetup, file: CablingSetup, asCreated: boolean): AddedCabling {
  const taken = takesFileCabling(own, file, asCreated);
  const clashFree = Object.values(own.screens).every((screen) => !screen.data && !screen.power);
  return { taken, reassigned: !taken && !(clashFree && sameShared(own, file)), own, file };
}

/**
 * What adding a project brings: the cabling to start from and that of the new screens (for `syncCabling`), see
 * `judgeAdded`. Where ports and phases are assigned again, the added plans lose them as those of a duplicate do:
 * both are shared by all screens.
 */
export function appendCabling(
  current: CablingSetup,
  incoming: CablingSetup,
  asCreated: boolean,
): { setup: CablingSetup; added: Record<string, ScreenCabling> } {
  const { taken, reassigned } = judgeAdded(current, incoming, asCreated);
  if (taken) return { setup: { ...incoming, screens: {} }, added: incoming.screens };
  if (!reassigned) return { setup: current, added: incoming.screens };
  const copies = Object.entries(incoming.screens).map(([id, screen]) => [id, copyScreenCabling(screen)] as const);
  return { setup: current, added: Object.fromEntries(copies) };
}

/** The setup with the edited plans cut to their screens; the same object when all panels are still there. */
function reconcile<S extends Pick<CablingSetup, 'screens'>>(
  setup: S,
  screens: readonly PatternConfig[],
  mode: CablingMode,
): S {
  let next = setup;
  for (const screen of screens) {
    const routing = setup.screens[screen.id]?.[mode];
    if (!routing) continue;
    const { routing: cut } = reconcileRouting(routing, screen);
    if (cut !== routing) next = withScreen(next, screen.id, { [mode]: cut });
  }
  return next;
}

const hasHandPlan = ({ screens }: CablingSetup) =>
  Object.values(screens).some((screen) => screen.data?.edited || screen.power?.edited);

/**
 * The cabling after any change of the screens: edit, delete, add, duplicate, reorder or append. `added` holds the
 * cabling of new screens (`copyScreenCabling` of the source for a duplicate). The same object when nothing of the
 * wiring changed. Call it in the same step as the change, so that undo takes both back.
 */
export function syncCabling(
  cabling: CablingSetup,
  before: readonly PatternConfig[],
  after: readonly PatternConfig[],
  added: Readonly<Record<string, ScreenCabling>> = {},
): CablingSetup {
  const addedIds = Object.keys(added);
  const affected =
    addedIds.length > 0 || before.length !== after.length || before.some((p, i) => changesWiring(p, after[i]!));
  if (!affected) return cabling;

  let next = addedIds.length > 0 ? { ...cabling, screens: { ...cabling.screens, ...added } } : cabling;
  // Only hand-made plans hold anything that a change of the screens could move
  if (hasHandPlan(next)) {
    // Both pin their numbers over the former screens before anything is cut
    next = patched(next, editPower(before, next, { screens: after, change: (s) => reconcile(s, after, 'power') }));
    next = patched(next, editData(before, next, { screens: after, change: (s) => reconcile(s, after, 'data') }));
  }

  const ids = new Set(after.map((p) => p.id));
  if (Object.keys(next.screens).every((id) => ids.has(id))) return next;
  return { ...next, screens: Object.fromEntries(Object.entries(next.screens).filter(([id]) => ids.has(id))) };
}
