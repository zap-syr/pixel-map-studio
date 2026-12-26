import { describe, expect, it } from 'vitest';
import type { CablingSetup, DataChain } from '../../types/cabling';
import { resolveDataCabling } from './data';
import { createDataRouting, createPowerRouting, createScreenCabling } from './defaults';
import { resolveProjectPower } from './power';
import { createCablingSelectors } from './selectors';
import { CENTER, IMAG_L, MX40, PROJECT, RUBY, columns, routed } from './testScreens';

const withScreen = (cabling: CablingSetup, id: string, patch: Parameters<typeof createScreenCabling>[0]): CablingSetup => ({
  ...cabling,
  screens: { ...cabling.screens, [id]: createScreenCabling({ ...cabling.screens[id], ...patch }) },
});
const powered = () =>
  PROJECT.reduce(
    (cabling, screen) => withScreen(cabling, screen.id, { panelPower: { ...RUBY }, power: createPowerRouting() }),
    routed(PROJECT, { ...MX40, units: 6 }),
  );

describe('cabling selectors', () => {
  it('give what the functions give', () => {
    const cabling = powered();
    const selectors = createCablingSelectors();
    expect(selectors.data(PROJECT, cabling).result).toEqual(resolveDataCabling(PROJECT, cabling));
    expect(selectors.power(PROJECT, cabling).project).toEqual(resolveProjectPower(PROJECT, cabling));
  });

  it('keep the object while nothing they depend on changes', () => {
    const cabling = powered();
    const selectors = createCablingSelectors();
    const data = selectors.data(PROJECT, cabling);
    const power = selectors.power(PROJECT, cabling);
    // New containers with the same content of each screen
    const copy = { ...cabling, controller: { ...cabling.controller }, screens: { ...cabling.screens } };
    expect(selectors.data([...PROJECT], copy)).toBe(data);
    expect(selectors.power([...PROJECT], copy)).toBe(power);
  });

  it('plan again only the screen that changed', () => {
    const cabling = powered();
    const selectors = createCablingSelectors();
    const before = selectors.data(PROJECT, cabling).result;
    const next = withScreen(cabling, 'CENTER', { data: createDataRouting({ settings: { ...createDataRouting().settings, direction: 'rows' } }) });
    const after = selectors.data(PROJECT, next).result;
    const center = PROJECT.findIndex((p) => p.id === 'CENTER');
    expect(after.screens[0]!.chains[0]!.load).toBe(before.screens[0]!.chains[0]!.load);
    expect(after.screens[center]!.chains[0]!.load).not.toBe(before.screens[center]!.chains[0]!.load);
  });

  it('see every controller field, and the units', () => {
    const selectors = createCablingSelectors();
    const screens = [CENTER, IMAG_L];
    const cabling = routed(screens, MX40);
    const view = () => selectors.data(screens, cabling).result;
    const first = view();
    for (const patch of [{ bitDepth: 10 as const }, { frameRate: 120 }, { backup: false }, { portPx: 100_000 }, { units: 2 }]) {
      const changed = selectors.data(screens, { ...cabling, controller: { ...MX40, ...patch } }).result;
      expect(changed).not.toBe(first);
      expect(changed).toEqual(resolveDataCabling(screens, { ...cabling, controller: { ...MX40, ...patch } }));
    }
  });

  it('count errors of each screen and of the project', () => {
    // Twice the panels of CENTER on one port
    const chains: DataChain[] = [{ panels: columns(6, [1, 2, 3, 4, 5, 6, 7, 8]), port: { unit: 1, port: 1 } }];
    const cabling = withScreen(routed([CENTER]), 'CENTER', { data: createDataRouting({ edited: true, chains }) });
    const view = createCablingSelectors().data([CENTER], { ...cabling, controller: { ...MX40, portPx: 100_000 } });
    expect(view.screens[0]!.errors).toBeGreaterThan(0);
    expect(view.errors).toBe(view.screens[0]!.errors);
  });

  it('count a screen whose panels do not fit a port as an error', () => {
    const view = createCablingSelectors().data([CENTER], routed([CENTER], { ...MX40, portPx: 10 }));
    expect(view.result.screens[0]!.problem).toBe('panel-too-large');
    expect(view.errors).toBe(1);
  });
});
