import { describe, expect, it } from 'vitest';
import type { CablingSetup } from '../../types/cabling';
import { createCablingSetup, createDataRouting, createPowerRouting, createScreenCabling } from './defaults';
import { parseCabling, remapCabling, serializeCabling } from './file';
import { CENTER, CENTER_HOLES, MX40, RUBY, columns, routed } from './testScreens';

const read = (raw: unknown, screens = [CENTER]) => {
  const warnings: string[] = [];
  return { cabling: parseCabling(raw, screens, warnings), warnings };
};
const through = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

const full = (): CablingSetup => ({
  ...routed([CENTER], { ...MX40, units: 3, portPx: 500_000 }),
  supply: { voltage: 208, phases: 3, breakerA: 20, cableA: 25, loadPercent: 70 },
  screens: {
    CENTER: createScreenCabling({
      data: createDataRouting({ startUnit: 2, edited: true, chains: [{ panels: columns(6, [1, 2]), port: { unit: 2, port: 3 } }] }),
      power: createPowerRouting({ edited: true, chains: [{ panels: columns(6, [1]), circuit: 4, phase: 2 }] }),
      panelPower: { ...RUBY, makerChain230: 12 },
      useMakerFigure: true,
    }),
  },
});

describe('parseCabling', () => {
  it('reads back what was written, without a warning', () => {
    const { cabling, warnings } = read(through(serializeCabling(full(), [CENTER])));
    expect(cabling).toEqual(full());
    expect(warnings).toEqual([]);
  });

  it('gives the defaults silently for a file without cabling', () => {
    for (const raw of [undefined, null, {}, { controller: {}, screens: {} }]) {
      expect(read(raw)).toEqual({ cabling: createCablingSetup(), warnings: [] });
    }
  });

  it('warns about what is not an object at all', () => {
    expect(read('MX40').warnings).toEqual(['The cabling of the project is invalid and was ignored.']);
    expect(read([]).warnings).toHaveLength(1);
    expect(read({ controller: 5, supply: 'x', screens: [] }).warnings).toEqual([
      'Cabling: invalid controller, supply, screens reset to default.',
    ]);
    expect(read({ screens: { CENTER: 7 } }).warnings).toEqual(['Screen "CENTER": the cabling is invalid and was ignored.']);
  });

  it('resets wrong controller and supply values and names them', () => {
    const { cabling, warnings } = read({
      controller: { family: 'barco', frameRate: 'fast', bitDepth: 9, units: 1e9, custom: { ports: 0 }, portPx: -1 },
      supply: { voltage: 0, phases: 2, breakerA: Infinity, loadPercent: 101 },
    });
    expect(cabling.controller).toEqual(createCablingSetup().controller);
    expect(cabling.supply).toEqual(createCablingSetup().supply);
    expect(warnings).toEqual([
      'Cabling: invalid controller family, controller frameRate, controller bitDepth, controller portPx, ' +
        'controller ports, controller units, supply voltage, supply phases, supply breakerA, supply loadPercent ' +
        'reset to default.',
    ]);
  });

  it('drops a device of another family', () => {
    expect(read({ controller: { family: 'brompton', device: 'mx40-pro' } }).cabling.controller.device).toBeNull();
  });

  it('keeps only panels the screen has and ports that can be numbers', () => {
    const raw = {
      screens: {
        CENTER: {
          data: {
            edited: true,
            startUnit: 1e9,
            chains: [
              { panels: ['6,8', '3,8', '3,8', '99,1', 'x', 7, '6,9'], port: { unit: 1e9, port: 1 } },
              { panels: ['4,8'], port: null },
              'chain',
            ],
          },
          power: { edited: true, chains: [{ panels: ['6,1'], circuit: -1, phase: 3 }] },
          panelPower: { maxW: 'high', connectorA: 0, powerFactor: 2, makerChain230: 1.5 },
        },
      },
    };
    const { cabling, warnings } = read(raw, [CENTER_HOLES]);
    expect(cabling.screens.CENTER!.data).toMatchObject({ startUnit: null, chains: [{ panels: ['6,8', '6,9'], port: null }] });
    expect(cabling.screens.CENTER!.data!.chains).toHaveLength(1);
    expect(cabling.screens.CENTER!.power!.chains).toEqual([{ panels: ['6,1'], circuit: null, phase: null }]);
    // A count of the maker is not rounded into a figure the maker never gave
    expect(cabling.screens.CENTER!.panelPower).toMatchObject({ maxW: null, connectorA: 16, powerFactor: 0.95, makerChain230: null });
    expect(warnings).toEqual([
      'Screen "CENTER": invalid cabling startUnit, port, chain, circuit, phase, panel maxW, panel connectorA, ' +
        'panel powerFactor, panel makerChain230 reset to default.',
      'Screen "CENTER": 6 panels of the cabling do not match the screen and were removed.',
    ]);
  });

  it('does not read the chains of an automatic plan', () => {
    const { cabling, warnings } = read({ screens: { CENTER: { data: { chains: 'junk' } } } });
    expect(cabling.screens.CENTER!.data).toEqual(createDataRouting());
    expect(warnings).toEqual([]);
  });

  it('drops the cabling of screens that are not there', () => {
    const raw = JSON.parse('{"screens":{"gone":{},"__proto__":{"data":{}}}}') as unknown;
    expect(read(raw).cabling.screens).toEqual({});
  });
});

describe('serializeCabling and remapCabling', () => {
  it('writes only screens of the project, under new ids for an import', () => {
    const cabling = { ...full(), screens: { ...full().screens, gone: createScreenCabling() } };
    expect(Object.keys(serializeCabling(cabling, [CENTER]).screens)).toEqual(['CENTER']);
    expect(Object.keys(remapCabling(full().screens, new Map([['CENTER', 'new']])))).toEqual(['new']);
  });
});
