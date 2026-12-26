// Screens and settings of the approved boards, shared by the tests of this folder.
import type { CablingSetup, DataRouting, PanelKey, PanelPower, RouteSettings } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { createDefaultPattern } from '../defaults';
import { panelKey } from '../panels';
import {
  createCablingSetup, createControllerSetup, createDataRouting, createPanelPower, createScreenCabling,
} from './defaults';

export function makeScreen(name: string, cols: number, rows: number, extra: Partial<PatternConfig> = {}): PatternConfig {
  return createDefaultPattern({
    id: name,
    screenName: name,
    cols,
    rows,
    panelResX: 192,
    panelResY: 192,
    physicalWidthMm: 500,
    physicalHeightMm: 500,
    ...extra,
  });
}

export const MAIN = makeScreen('MAIN', 40, 10);
export const CENTER = makeScreen('CENTER', 18, 6);
export const IMAG_L = makeScreen('IMAG L', 2, 10, { panelResX: 200, panelResY: 200 });
export const IMAG_R = makeScreen('IMAG R', 2, 10, { panelResX: 200, panelResY: 200 });
export const PROJECT = [MAIN, CENTER, IMAG_L, IMAG_R];

/** Board 4: a window of eight removed panels. */
export const CENTER_HOLES: PatternConfig = {
  ...CENTER,
  removedPanels: [3, 4].flatMap((row) => [8, 9, 10, 11].map((col) => panelKey(row, col))),
};

export const RUBY: PanelPower = createPanelPower({
  preset: 'ROE Ruby RB2.6F',
  maxW: 210,
  avgW: 105,
  weightKg: 8.1,
  source: 'ROE brochure, Sep 2025',
});

export const MX40 = createControllerSetup({ family: 'novastar-mx', backup: true });

/** A setup with every given screen routed automatically. */
export function routed(
  screens: readonly PatternConfig[],
  controller = MX40,
  settings?: Partial<RouteSettings>,
  routing: Partial<DataRouting> = {},
): CablingSetup {
  const data = () => {
    const base = createDataRouting(routing);
    return { ...base, settings: { ...base.settings, ...settings } };
  };
  return {
    ...createCablingSetup(),
    controller,
    screens: Object.fromEntries(screens.map((s) => [s.id, createScreenCabling({ data: data(), panelPower: RUBY })])),
  };
}

/** Whole columns as a snake from the bottom: the panels of one chain. */
export function columns(rows: number, cols: number[]): PanelKey[] {
  return cols.flatMap((col, i) =>
    Array.from({ length: rows }, (_, r) => panelKey(i % 2 === 0 ? rows - r : r + 1, col)),
  );
}
