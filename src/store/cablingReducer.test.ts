import { describe, expect, it } from 'vitest';
import { resolveDataCabling } from '../lib/cabling/data';
import { createCablingSetup, createControllerSetup } from '../lib/cabling/defaults';
import { resolveProjectPower } from '../lib/cabling/power';
import { CENTER, IMAG_L, IMAG_R, MX40, PROJECT, RUBY, columns, makeScreen, routed } from '../lib/cabling/testScreens';
import type { CablingSetup, PanelPowerPreset } from '../types/cabling';
import type { PatternConfig } from '../types/pattern';
import {
  cablingReducer, copyScreenCabling, syncCabling, type CablingAction, type CablingState,
} from './cablingReducer';

const state = (patterns: readonly PatternConfig[], cabling: CablingSetup): CablingState => ({ patterns, cabling });
const run = (from: CablingState, ...actions: CablingAction[]) => actions.reduce<CablingState>(cablingReducer, from);
const data = (s: CablingState, id: string) => s.cabling.screens[id]!.data!;
const power = (s: CablingState, id: string) => s.cabling.screens[id]!.power!;
const ports = (s: CablingState, id: string) =>
  resolveDataCabling(s.patterns, s.cabling)
    .screens.find((screen) => screen.id === id)!
    .chains.map((chain) => (chain.port ? `${chain.port.unit}:${chain.port.port}` : '-'));

/** CENTER with its first chain cut by one panel, which makes the plan hand-made. */
function handCenter(screens: readonly PatternConfig[] = [CENTER], units = 1): CablingState {
  const auto = state(screens, routed(screens, { ...MX40, units }));
  return run(auto, { type: 'cabling/drawChain', mode: 'data', id: 'CENTER', index: 0, path: columns(6, [1]) });
}

describe('controller and supply', () => {
  it('keeps the state for what changes nothing or is not a value', () => {
    const from = state(PROJECT, routed(PROJECT));
    const same: CablingAction[] = [
      { type: 'cabling/model', family: 'novastar-mx', device: null },
      { type: 'cabling/model', family: 'novastar-mx', device: 'mx40-pro' },
      { type: 'cabling/controller', patch: { frameRate: 60, backup: true } },
      { type: 'cabling/controller', patch: { units: 0 } },
      { type: 'cabling/controller', patch: { units: 1000 } },
      { type: 'cabling/controller', patch: { portPx: -5 } },
      { type: 'cabling/controller', patch: { custom: { ports: 0 } } },
      { type: 'cabling/supply', patch: { voltage: 230 } },
    ];
    for (const action of same.slice(0, 1)) expect(run(from, action)).toBe(from);
    for (const action of same.slice(2)) expect(run(from, action)).toBe(from);
  });

  it('chooses a model and drops the own limit of the former one', () => {
    const from = run(state(PROJECT, createCablingSetup()), { type: 'cabling/model', family: 'brompton', device: 's8' });
    const own = run(from, { type: 'cabling/controller', patch: { portPx: 400_000 } });
    expect(own.cabling.controller.portPx).toBe(400_000);
    const next = run(own, { type: 'cabling/model', family: 'novastar-mx', device: null });
    expect(next.cabling.controller).toMatchObject({ family: 'novastar-mx', portPx: null });
  });

  it('pins a hand-made plan before the controller changes its ports', () => {
    const from = handCenter();
    const before = ports(from, 'CENTER');
    const next = run(from, { type: 'cabling/controller', patch: { backup: false } });
    expect(ports(next, 'CENTER')).toEqual(before);
  });
});

describe('routing', () => {
  it('routes a screen and adds the units it needs, once', () => {
    const empty = state(PROJECT, { ...createCablingSetup(), controller: MX40 });
    const one = run(empty, { type: 'cabling/autoRoute', mode: 'data', id: 'MAIN' });
    expect(one.cabling.controller.units).toBe(4);
    expect(data(one, 'MAIN')).toMatchObject({ edited: false, chains: [] });
    expect(run(one, { type: 'cabling/autoRoute', mode: 'data', id: 'MAIN' })).toBe(one);
    const all = PROJECT.reduce((s, p) => run(s, { type: 'cabling/autoRoute', mode: 'data', id: p.id }), one);
    expect(all.cabling.controller.units).toBe(6);
  });

  it('draws a hand-made plan again', () => {
    const hand = handCenter();
    expect(data(hand, 'CENTER').edited).toBe(true);
    const auto = run(hand, { type: 'cabling/autoRoute', mode: 'data', id: 'CENTER' });
    expect(data(auto, 'CENTER')).toMatchObject({ edited: false, chains: [] });
  });

  it('clears a routing and leaves the ports of hand-made plans', () => {
    const from = handCenter([IMAG_L, CENTER], 2);
    const held = ports(from, 'CENTER');
    const next = run(from, { type: 'cabling/clear', mode: 'data', id: 'IMAG L' });
    expect(next.cabling.screens['IMAG L']!.data).toBeNull();
    expect(ports(next, 'CENTER')).toEqual(held);
    expect(run(next, { type: 'cabling/clear', mode: 'data', id: 'IMAG L' })).toBe(next);
  });

  it('keeps the chains of a hand-made plan when a setting changes', () => {
    const hand = handCenter();
    const next = run(hand, { type: 'cabling/routing', mode: 'data', id: 'CENTER', patch: { direction: 'rows' } });
    expect(data(next, 'CENTER').settings.direction).toBe('rows');
    expect(data(next, 'CENTER').chains).toEqual(data(hand, 'CENTER').chains);
    expect(run(next, { type: 'cabling/routing', mode: 'data', id: 'CENTER', patch: { direction: 'rows' } })).toBe(next);
  });

  it('routes a screen whose setting is changed first', () => {
    const from = state([CENTER], { ...createCablingSetup(), controller: MX40 });
    const next = run(from, { type: 'cabling/routing', mode: 'data', id: 'CENTER', patch: { keepWhole: false } });
    expect(data(next, 'CENTER').settings.keepWhole).toBe(false);
  });
});

describe('drawing data chains', () => {
  it('draws on a screen that is not routed, as a hand-made plan with a port', () => {
    const from = state([CENTER], { ...createCablingSetup(), controller: MX40 });
    const path = columns(6, [3, 4]);
    const next = run(from, { type: 'cabling/drawChain', mode: 'data', id: 'CENTER', index: null, path });
    expect(data(next, 'CENTER')).toMatchObject({ edited: true, chains: [{ panels: path, port: { unit: 1, port: 1 } }] });
  });

  it('takes panels off other chains and leaves their ports', () => {
    const from = state([CENTER], routed([CENTER]));
    const before = ports(from, 'CENTER');
    const path = columns(6, [1, 2, 3]);
    const next = run(from, { type: 'cabling/drawChain', mode: 'data', id: 'CENTER', index: 0, path });
    expect(data(next, 'CENTER').chains[0]!.panels).toEqual(path);
    expect(data(next, 'CENTER').chains.map((c) => c.port!.port)).toEqual(before.map((p) => Number(p.split(':')[1])));
  });

  it('refuses a drawing that is none', () => {
    const from = state([CENTER], routed([CENTER]));
    const first = resolveDataCabling(from.patterns, from.cabling).screens[0]!.chains[0]!.panels;
    const draw = (index: number | null, path: string[]): CablingAction =>
      ({ type: 'cabling/drawChain', mode: 'data', id: 'CENTER', index, path });
    for (const action of [
      draw(null, []), draw(0, [...first]), draw(99, ['1,1']), draw(0, ['1,1', '1,1']), draw(0, ['7,1']),
      { type: 'cabling/deleteChain', mode: 'data', id: 'CENTER', index: 99 } as const,
      { type: 'cabling/drawChain', mode: 'data', id: 'gone', index: null, path: ['1,1'] } as const,
    ]) {
      expect(run(from, action)).toBe(from);
    }
  });

  it('deletes a chain and leaves the other ports where they are', () => {
    const next = run(state([CENTER], routed([CENTER])), { type: 'cabling/deleteChain', mode: 'data', id: 'CENTER', index: 0 });
    expect(ports(next, 'CENTER')[0]).toBe('1:2');
  });

  it('moves a chain to a free port and refuses a held one and a backup one', () => {
    const from = state([CENTER, IMAG_L], routed([CENTER, IMAG_L]));
    const move = (port: number): CablingAction => ({ type: 'cabling/movePort', id: 'CENTER', index: 0, port: { unit: 1, port } });
    expect(run(from, move(1))).toBe(from);
    expect(run(from, move(2))).toBe(from);
    expect(run(from, move(11))).toBe(from);
    const hand = run(state([CENTER], routed([CENTER])), move(10));
    expect(ports(hand, 'CENTER')[0]).toBe('1:10');
  });
});

describe('units', () => {
  const two = () => run(state([CENTER], routed([CENTER])), { type: 'cabling/controller', patch: { units: 2 } });

  it('moves one chain to a unit that has a free port', () => {
    const next = run(two(), { type: 'cabling/moveToUnit', id: 'CENTER', index: 0, unit: 2 });
    expect(ports(next, 'CENTER')[0]).toBe('2:1');
    expect(run(next, { type: 'cabling/moveToUnit', id: 'CENTER', index: 0, unit: 2 })).toBe(next);
    expect(run(next, { type: 'cabling/moveToUnit', id: 'CENTER', index: 0, unit: 3 })).toBe(next);
  });

  it('starts a screen on a unit and refuses one that is not there', () => {
    const from = two();
    expect(run(from, { type: 'cabling/startUnit', id: 'CENTER', unit: 3 })).toBe(from);
    const next = run(from, { type: 'cabling/startUnit', id: 'CENTER', unit: 2 });
    expect(ports(next, 'CENTER')[0]).toBe('2:1');
    expect(run(next, { type: 'cabling/startUnit', id: 'CENTER', unit: 2 })).toBe(next);
  });

  it('adds a unit and moves a hand-made screen there in one action', () => {
    const hand = handCenter();
    const next = run(hand, { type: 'cabling/moveToNewUnit', id: 'CENTER' });
    expect(next.cabling.controller.units).toBe(2);
    expect(ports(next, 'CENTER').every((port) => port.startsWith('2:'))).toBe(true);
  });

  it('adds no unit for a screen that is not routed', () => {
    const from = state([CENTER], { ...createCablingSetup(), controller: MX40 });
    expect(run(from, { type: 'cabling/moveToNewUnit', id: 'CENTER' })).toBe(from);
  });

  it('takes the ports the chains have now as the plan', () => {
    const next = run(handCenter(), { type: 'cabling/controller', patch: { backup: false, units: 2 } });
    const moved = run(next, { type: 'cabling/movePort', id: 'CENTER', index: 0, port: { unit: 1, port: 20 } });
    const backed = run(moved, { type: 'cabling/controller', patch: { backup: true } });
    expect(data(backed, 'CENTER').chains[0]!.port).toEqual({ unit: 1, port: 20 });
    const accepted = run(backed, { type: 'cabling/acceptPorts', id: 'CENTER' });
    expect(data(accepted, 'CENTER').chains[0]!.port).not.toEqual({ unit: 1, port: 20 });
    expect(run(accepted, { type: 'cabling/acceptPorts', id: 'CENTER' })).toBe(accepted);
  });
});

describe('power', () => {
  const preset: PanelPowerPreset = { id: 'ruby', name: RUBY.preset, power: { ...RUBY } };
  const center = () =>
    run(
      state([CENTER], createCablingSetup()),
      { type: 'cabling/panelPreset', id: 'CENTER', preset },
      { type: 'cabling/autoRoute', mode: 'power', id: 'CENTER' },
    );

  it('copies the values of a preset and forgets its name once a value is changed', () => {
    const from = center();
    expect(from.cabling.screens.CENTER!.panelPower).toEqual(RUBY);
    expect(run(from, { type: 'cabling/panelPreset', id: 'CENTER', preset })).toBe(from);
    const next = run(from, { type: 'cabling/panelPower', id: 'CENTER', patch: { maxW: 200 } });
    expect(next.cabling.screens.CENTER!.panelPower).toMatchObject({ preset: '', maxW: 200 });
  });

  it('puts back the panel as it was, the name of the preset included', () => {
    const from = center();
    const changed = run(from, { type: 'cabling/panelPower', id: 'CENTER', patch: { weightKg: 7 } });
    const panelPower = from.cabling.screens.CENTER!.panelPower;
    const back = run(changed, { type: 'cabling/panelRestore', id: 'CENTER', panelPower });
    expect(back.cabling.screens).toEqual(from.cabling.screens);
    expect(run(from, { type: 'cabling/panelRestore', id: 'CENTER', panelPower })).toBe(from);
  });

  it('takes no preset without the maximum power', () => {
    const from = center();
    const empty = { id: 'x', name: 'New', power: { ...preset.power, maxW: null } };
    expect(run(from, { type: 'cabling/panelPreset', id: 'CENTER', preset: empty })).toBe(from);
  });

  it('chooses the phase of a circuit and keeps the other phases', () => {
    const from = center();
    const phases = (s: CablingState) => resolveProjectPower(s.patterns, s.cabling).screens[0]!.chains.map((c) => c.phase);
    const before = phases(from);
    const next = run(from, { type: 'cabling/phase', id: 'CENTER', index: 0, phase: 2 });
    expect(phases(next)).toEqual([2, ...before.slice(1)]);
    expect(run(next, { type: 'cabling/phase', id: 'CENTER', index: 0, phase: 2 })).toBe(next);
    const single = run(next, { type: 'cabling/supply', patch: { phases: 1 } });
    expect(run(single, { type: 'cabling/phase', id: 'CENTER', index: 0, phase: 1 })).toBe(single);
  });

  it('draws circuits by hand, also before the values are known', () => {
    const from = state([CENTER], createCablingSetup());
    const next = run(from, { type: 'cabling/drawChain', mode: 'power', id: 'CENTER', index: null, path: columns(6, [1]) });
    expect(power(next, 'CENTER')).toMatchObject({ edited: true, chains: [{ circuit: 1 }] });
    const auto = run(next, { type: 'cabling/autoRoute', mode: 'power', id: 'CENTER' });
    expect(power(auto, 'CENTER')).toMatchObject({ edited: false, chains: [] });
    expect(run(auto, { type: 'cabling/autoRoute', mode: 'power', id: 'CENTER' })).toBe(auto);
  });
});

describe('syncCabling', () => {
  const after = (s: CablingState, patterns: readonly PatternConfig[], added = {}) =>
    state(patterns, syncCabling(s.cabling, s.patterns, patterns, added));

  it('keeps the object when the wiring is not touched', () => {
    const from = handCenter();
    expect(syncCabling(from.cabling, from.patterns, from.patterns)).toBe(from.cabling);
    const renamed = [{ ...CENTER, screenName: 'Center wall', colorTheme: 'red' as const }];
    expect(syncCabling(from.cabling, from.patterns, renamed)).toBe(from.cabling);
    const auto = state([CENTER], routed([CENTER]));
    expect(syncCabling(auto.cabling, auto.patterns, [{ ...CENTER, cols: 4 }])).toBe(auto.cabling);
  });

  it('cuts a hand-made plan to a smaller grid and to removed panels', () => {
    const from = handCenter();
    const shrunk = after(from, [{ ...CENTER, cols: 4 }]);
    const panels = data(shrunk, 'CENTER').chains.flatMap((c) => c.panels);
    expect(panels.every((key) => Number(key.split(',')[1]) <= 4)).toBe(true);
    const holed = after(from, [{ ...CENTER, removedPanels: ['6,1'] }]);
    expect(data(holed, 'CENTER').chains[0]!.panels).toEqual(columns(6, [1]).slice(1));
  });

  it('removes the cabling of a deleted screen and keeps the ports of the others', () => {
    const screens = [IMAG_L, CENTER, IMAG_R];
    // Two units: every chain has a port before the deletion, so none may change
    const from = handCenter(screens, 2);
    const held = ports(from, 'CENTER');
    const next = after(from, [CENTER, IMAG_R]);
    expect(Object.keys(next.cabling.screens).sort()).toEqual(['CENTER', 'IMAG R']);
    expect(ports(next, 'CENTER')).toEqual(held);
    // Also without any hand-made plan
    const auto = state(screens, routed(screens));
    expect(Object.keys(after(auto, [CENTER]).cabling.screens)).toEqual(['CENTER']);
  });

  it('keeps the ports of a hand-made plan when screens are reordered or added in front', () => {
    const from = handCenter([CENTER, IMAG_L]);
    const held = ports(from, 'CENTER');
    expect(ports(after(from, [IMAG_L, CENTER]), 'CENTER')).toEqual(held);
    expect(ports(after(from, [makeScreen('NEW', 4, 4), CENTER, IMAG_L]), 'CENTER')).toEqual(held);
  });

  it('gives the copy of a hand-made plan ports of its own', () => {
    const from = handCenter();
    const held = ports(from, 'CENTER');
    const copy = { ...CENTER, id: 'COPY', screenName: 'CENTER COPY' };
    const next = after(from, [CENTER, copy], { COPY: copyScreenCabling(from.cabling.screens.CENTER!) });
    expect(ports(next, 'CENTER')).toEqual(held);
    expect(data(next, 'COPY').chains.map((c) => c.panels)).toEqual(data(next, 'CENTER').chains.map((c) => c.panels));
    const copied = ports(next, 'COPY').filter((port) => port !== '-');
    expect(copied.length).toBeGreaterThan(0);
    expect(copied.some((port) => held.includes(port))).toBe(false);
  });

  it('keeps circuit numbers when a removed panel empties a circuit', () => {
    const controller = createControllerSetup();
    const from = run(
      state([CENTER], { ...routed([CENTER], controller), screens: {} }),
      { type: 'cabling/panelPower', id: 'CENTER', patch: { maxW: 210 } },
      { type: 'cabling/drawChain', mode: 'power', id: 'CENTER', index: null, path: ['6,1'] },
      { type: 'cabling/drawChain', mode: 'power', id: 'CENTER', index: null, path: ['6,2'] },
    );
    const next = after(from, [{ ...CENTER, removedPanels: ['6,1'] }]);
    expect(power(next, 'CENTER').chains.map((c) => c.circuit)).toEqual([2]);
  });
});
