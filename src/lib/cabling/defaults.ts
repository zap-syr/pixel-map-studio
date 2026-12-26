import type {
  CablingSetup, ControllerSetup, DataRouting, PanelPower, PowerRouting, RouteSettings, ScreenCabling, SupplySetup,
} from '../../types/cabling';

export function createRouteSettings(overrides: Partial<RouteSettings> = {}): RouteSettings {
  return { direction: 'columns', pattern: 'snake', corner: 'bottom-left', keepWhole: true, ...overrides };
}

export function createControllerSetup(overrides: Partial<ControllerSetup> = {}): ControllerSetup {
  return {
    family: null,
    device: null,
    frameRate: 60,
    bitDepth: 8,
    lowLatency: false,
    backup: false,
    portPx: null,
    // The safe side for unknown hardware: empty places count
    custom: { ports: 8, totalPx: null, countsRectangle: true },
    units: 1,
    ...overrides,
  };
}

export function createSupplySetup(overrides: Partial<SupplySetup> = {}): SupplySetup {
  return { voltage: 230, phases: 3, breakerA: 16, cableA: 20, loadPercent: 80, ...overrides };
}

export function createPanelPower(overrides: Partial<PanelPower> = {}): PanelPower {
  return {
    preset: '',
    maxW: null,
    avgW: null,
    weightKg: null,
    connectorA: 16,
    powerFactor: 0.95,
    makerChain230: null,
    makerChain120: null,
    source: '',
    ...overrides,
  };
}

export function createDataRouting(overrides: Partial<DataRouting> = {}): DataRouting {
  return { settings: createRouteSettings(), startUnit: null, edited: false, chains: [], ...overrides };
}

export function createPowerRouting(overrides: Partial<PowerRouting> = {}): PowerRouting {
  return { settings: createRouteSettings(), edited: false, chains: [], ...overrides };
}

export function createScreenCabling(overrides: Partial<ScreenCabling> = {}): ScreenCabling {
  return { data: null, power: null, panelPower: createPanelPower(), useMakerFigure: false, ...overrides };
}

export function createCablingSetup(): CablingSetup {
  return { controller: createControllerSetup(), supply: createSupplySetup(), screens: {} };
}
