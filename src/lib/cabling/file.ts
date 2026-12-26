// The `cabling` part of a project file: what is written, and the validation of what is read. A field that is
// missing gets its default silently (older files), a wrong one gets it with a warning. Pure.
import type {
  CablingDefaults, CablingSetup, ControllerSetup, DataChain, DataRouting, PanelKey, PowerChain, PowerRouting,
  RouteSettings, ScreenCabling, SupplySetup,
} from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { isObject, type Json } from '../fileFields';
import { formatCount } from '../names';
import { CONTROLLER_DEVICES, CONTROLLER_FAMILIES } from './controllers';
import {
  createCablingSetup, createControllerSetup, createDataRouting, createPowerRouting, createRouteSettings,
  createScreenCabling, createSupplySetup,
} from './defaults';
import { getPresentMask, isPresent } from './grid';
import {
  MAX_PORTS, MAX_UNITS, isCount, isPanelKey, isPhase, isPortRef, readField, readPanelPower, readRange,
} from './validate';

const oneOf =
  <T>(values: readonly T[]) =>
  (value: unknown): T | null =>
    values.includes(value as T) ? (value as T) : null;

const flag = (value: unknown) => (typeof value === 'boolean' ? value : null);

/** An object field of the file; `{}` when missing, listed in `reset` when it is something else. */
function readObject(raw: Json, key: string, reset: string[]): Json {
  const value = raw[key];
  if (isObject(value)) return value;
  if (value !== undefined && value !== null) reset.push(key);
  return {};
}

/** Only the entries of the screens that are there: the cabling of a screen goes with it. */
export function serializeCabling(cabling: CablingSetup, screens: readonly { id: string }[]): CablingSetup {
  const entries = screens.flatMap(({ id }) => {
    const screen = cabling.screens[id];
    return screen ? [[id, screen] as const] : [];
  });
  return { ...cabling, screens: Object.fromEntries(entries) };
}

/** The cabling of imported screens under their new ids. */
export function remapCabling(
  screens: Readonly<Record<string, ScreenCabling>>,
  ids: ReadonlyMap<string, string>,
): Record<string, ScreenCabling> {
  return Object.fromEntries(Object.entries(screens).map(([id, screen]) => [ids.get(id) ?? id, screen]));
}

function readController(raw: Json, reset: string[]): ControllerSetup {
  const base = createControllerSetup();
  const inner: string[] = [];
  const family = readField(raw, 'family', oneOf(CONTROLLER_FAMILIES.map((f) => f.id)), base.family, inner);
  const devices = CONTROLLER_DEVICES.filter((d) => d.family === family).map((d) => d.id);
  const custom = readObject(raw, 'custom', inner);
  const controller: ControllerSetup = {
    family,
    device: readField<string | null>(raw, 'device', oneOf(devices), base.device, inner),
    frameRate: readField(raw, 'frameRate', readRange(1, 1000), base.frameRate, inner),
    bitDepth: readField(raw, 'bitDepth', oneOf([8, 10, 12] as const), base.bitDepth, inner),
    lowLatency: readField(raw, 'lowLatency', flag, base.lowLatency, inner),
    backup: readField(raw, 'backup', flag, base.backup, inner),
    portPx: readField<number | null>(raw, 'portPx', readRange(1, 1e9), base.portPx, inner),
    custom: {
      ports: readField(custom, 'ports', readRange(1, MAX_PORTS, true), base.custom.ports, inner),
      totalPx: readField<number | null>(custom, 'totalPx', readRange(1, 1e12), base.custom.totalPx, inner),
      countsRectangle: readField(custom, 'countsRectangle', flag, base.custom.countsRectangle, inner),
    },
    units: readField(raw, 'units', readRange(1, MAX_UNITS, true), base.units, inner),
  };
  reset.push(...inner.map((field) => `controller ${field}`));
  return controller;
}

function readSupply(raw: Json, reset: string[]): SupplySetup {
  const base = createSupplySetup();
  const inner: string[] = [];
  const supply: SupplySetup = {
    voltage: readField(raw, 'voltage', readRange(1, 1000), base.voltage, inner),
    phases: readField(raw, 'phases', oneOf([1, 3] as const), base.phases, inner),
    breakerA: readField(raw, 'breakerA', readRange(0.1, 10_000), base.breakerA, inner),
    cableA: readField(raw, 'cableA', readRange(0.1, 10_000), base.cableA, inner),
    loadPercent: readField(raw, 'loadPercent', readRange(1, 100), base.loadPercent, inner),
  };
  reset.push(...inner.map((field) => `supply ${field}`));
  return supply;
}

function readSettings(raw: Json, reset: string[]): RouteSettings {
  const base = createRouteSettings();
  return {
    direction: readField(raw, 'direction', oneOf(['columns', 'rows'] as const), base.direction, reset),
    pattern: readField(raw, 'pattern', oneOf(['snake', 'same'] as const), base.pattern, reset),
    corner: readField(
      raw, 'corner', oneOf(['bottom-left', 'bottom-right', 'top-left', 'top-right'] as const), base.corner, reset,
    ),
    keepWhole: readField(raw, 'keepWhole', flag, base.keepWhole, reset),
  };
}

/** What was dropped from the hand-made chains of one screen. */
interface Dropped {
  panels: number;
}

/**
 * The chains of a hand-made plan: only panels the screen has, none twice in one chain. A panel in two chains is
 * kept, the checks of the view report it.
 */
function readChains<C>(
  raw: Json,
  screen: PatternConfig,
  dropped: Dropped,
  reset: string[],
  read: (chain: Json, panels: PanelKey[]) => C,
): C[] {
  if (raw.chains === undefined) return [];
  if (!Array.isArray(raw.chains)) {
    reset.push('chains');
    return [];
  }
  const mask = getPresentMask(screen);
  const chains: C[] = [];
  for (const chain of raw.chains.slice(0, mask.length)) {
    if (!isObject(chain) || !Array.isArray(chain.panels)) {
      reset.push('chain');
      continue;
    }
    const panels: PanelKey[] = [];
    const seen = new Set<PanelKey>();
    for (const key of chain.panels as unknown[]) {
      if (!isPanelKey(key) || seen.has(key) || !isPresent(key, screen, mask)) {
        dropped.panels++;
        continue;
      }
      seen.add(key);
      panels.push(key);
    }
    if (panels.length > 0) chains.push(read(chain, panels));
  }
  return chains;
}

const orNull = <T>(value: unknown, test: (v: unknown) => v is T, name: string, reset: string[]): T | null => {
  if (value === undefined || value === null) return null;
  if (test(value)) return value;
  reset.push(name);
  return null;
};

const isStartUnit = (value: unknown): value is number => isCount(value) && value <= MAX_UNITS;

function readDataRouting(raw: Json, screen: PatternConfig, dropped: Dropped, reset: string[]): DataRouting {
  const base = createDataRouting();
  const edited = readField(raw, 'edited', flag, base.edited, reset);
  return {
    settings: readSettings(readObject(raw, 'settings', reset), reset),
    startUnit: orNull(raw.startUnit, isStartUnit, 'startUnit', reset),
    edited,
    // An automatic plan is computed: what a file holds for it is not read
    chains: edited
      ? readChains(raw, screen, dropped, reset, (chain, panels): DataChain => {
          const port = orNull(chain.port, isPortRef, 'port', reset);
          return { panels, port: port && { unit: port.unit, port: port.port } };
        })
      : [],
  };
}

function readPowerRouting(raw: Json, screen: PatternConfig, dropped: Dropped, reset: string[]): PowerRouting {
  const edited = readField(raw, 'edited', flag, createPowerRouting().edited, reset);
  return {
    settings: readSettings(readObject(raw, 'settings', reset), reset),
    edited,
    chains: edited
      ? readChains(raw, screen, dropped, reset, (chain, panels): PowerChain => ({
          panels,
          circuit: orNull(chain.circuit, isCount, 'circuit', reset),
          phase: orNull(chain.phase, isPhase, 'phase', reset),
        }))
      : [],
  };
}

function readScreen(raw: unknown, screen: PatternConfig, warnings: string[]): ScreenCabling | null {
  if (!isObject(raw)) {
    warnings.push(`Screen "${screen.screenName}": the cabling is invalid and was ignored.`);
    return null;
  }
  const reset: string[] = [];
  const dropped: Dropped = { panels: 0 };
  /** A routing, or null for a screen that is not routed. */
  const routing = <T>(key: 'data' | 'power', read: (value: Json) => T): T | null => {
    const value = raw[key];
    if (isObject(value)) return read(value);
    if (value !== undefined && value !== null) reset.push(key);
    return null;
  };
  const panel: string[] = [];
  const result = createScreenCabling({
    data: routing('data', (value) => readDataRouting(value, screen, dropped, reset)),
    power: routing('power', (value) => readPowerRouting(value, screen, dropped, reset)),
    panelPower: readPanelPower(readObject(raw, 'panelPower', reset), panel),
    useMakerFigure: readField(raw, 'useMakerFigure', flag, false, reset),
  });
  reset.push(...panel.map((field) => `panel ${field}`));
  if (reset.length > 0) {
    warnings.push(`Screen "${screen.screenName}": invalid cabling ${[...new Set(reset)].join(', ')} reset to default.`);
  }
  const { panels } = dropped;
  if (panels > 0) {
    const [match, was] = panels === 1 ? ['does', 'was'] : ['do', 'were'];
    warnings.push(
      `Screen "${screen.screenName}": ${formatCount(panels, 'panel')} of the cabling ${match} not match the screen ` +
        `and ${was} removed.`,
    );
  }
  return result;
}

/** The stored defaults of the settings, read field by field as a project file is; what does not fit is left out. */
export function parseCablingDefaults(raw: unknown): CablingDefaults {
  const stored = isObject(raw) ? raw : {};
  const { family, device, backup } = readController(stored, []);
  return { family, device, backup, supply: readSupply(readObject(stored, 'supply', []), []) };
}

/** `screens` are the screens of the file, already validated: the cabling of any other id is dropped. */
export function parseCabling(raw: unknown, screens: readonly PatternConfig[], warnings: string[]): CablingSetup {
  const setup = createCablingSetup();
  if (raw === undefined || raw === null) return setup;
  if (!isObject(raw)) {
    warnings.push('The cabling of the project is invalid and was ignored.');
    return setup;
  }
  const reset: string[] = [];
  setup.controller = readController(readObject(raw, 'controller', reset), reset);
  setup.supply = readSupply(readObject(raw, 'supply', reset), reset);
  const entries = readObject(raw, 'screens', reset);
  if (reset.length > 0) warnings.push(`Cabling: invalid ${reset.join(', ')} reset to default.`);
  for (const screen of screens) {
    // Own keys only: an id like "constructor" must not find the object's own members
    if (!Object.hasOwn(entries, screen.id)) continue;
    const read = readScreen(entries[screen.id], screen, warnings);
    if (read) setup.screens[screen.id] = read;
  }
  return setup;
}
