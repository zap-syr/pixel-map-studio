import { describe, expect, it } from 'vitest';
import type { CablingSetup, PortRef } from '../../types/cabling';
import { editData, editPower, moveScreenToUnit, type DataSetup, type PowerSetup } from './changes';
import { checkData } from './checks';
import { getCapacity } from './controllers';
import { acceptPorts, assignData, planScreenData, resolveDataCabling, toEditedData } from './data';
import {
  createCablingSetup, createControllerSetup, createDataRouting, createPowerRouting, createScreenCabling,
} from './defaults';
import { deleteChain, drawChain, moveChainToPort } from './edit';
import { resolveProjectPower, toEditedPower } from './power';
import { makeScreen, MX40, routed, RUBY } from './testScreens';
import { formatScreenMove, formatStartUnit } from './text';

const A = makeScreen('A', 3, 6);
const B = makeScreen('B', 4, 6);
const WIDER = makeScreen('A', 6, 6);
const MX = createControllerSetup({ family: 'novastar-mx' });

const ports = (screens: Parameters<typeof resolveDataCabling>[0], setup: DataSetup, at: number) =>
  resolveDataCabling(screens, setup).screens[at]!.chains.map((c) => c.port && `${c.port.unit}.${c.port.port}`);
const stored = (setup: DataSetup, id: string) =>
  setup.screens[id]!.data!.chains.map((c) => c.port && `${c.port.unit}.${c.port.port}`);
const draw = (setup: DataSetup, id = 'B') =>
  editData([A, B], setup, { id, chains: (chains) => drawChain(chains, null, ['6,1', '5,1'], { port: null }).chains });

describe('a change of the signal wiring', () => {
  it('pins a drawn chain, which then stays when an automatic screen grows', () => {
    const setup = draw(routed([A, B], MX));
    const before = ports([A, B], setup, 1);
    expect(stored(setup, 'B')).toEqual(before);
    expect(before).not.toContain(null);
    const after = resolveDataCabling([WIDER, B], setup);
    expect(ports([WIDER, B], setup, 1)).toEqual(before);
    expect(checkData(B, after)).toEqual([]);
  });

  it('pins a chain as soon as it has room', () => {
    // Ten columns of ten panels fill the ten port pairs, so a new chain has no port
    const full = makeScreen('A', 10, 10);
    const hand = editData([full], routed([full]), { id: 'A', chains: (chains) => chains });
    const drawn = editData([full], hand, {
      id: 'A',
      chains: (chains) => drawChain(chains, null, ['1,1'], { port: null }).chains,
    });
    expect(stored(drawn, 'A').at(-1)).toBeNull();
    const more = editData([full], drawn, {
      change: (c) => ({ ...c, controller: { ...c.controller, units: 2 } }),
    });
    expect(stored(more, 'A').at(-1)).toBe('2.1');
  });

  it('pins before the change, also a plan that was stored without ports', () => {
    const data = createDataRouting({ edited: true, chains: [{ panels: ['1,1'], port: null }] });
    const setup: DataSetup = {
      controller: MX,
      screens: { A: routed([A], MX).screens.A!, B: createScreenCabling({ data }) },
    };
    const after = editData([A, B], setup, { screens: [WIDER, B] });
    expect(stored(after, 'B')).toEqual(ports([A, B], setup, 1));
  });

  it('keeps the other chains when one is deleted, and pins accepted ports', () => {
    const hand = editData([A, B], routed([A, B], MX), { id: 'B', chains: (chains) => chains });
    const without = editData([A, B], hand, { id: 'B', chains: (chains) => deleteChain(chains, 0) });
    expect(stored(without, 'B')).toEqual(stored(hand, 'B').slice(1));

    // Backup turns port 15 into a backup port
    const data = createDataRouting({ edited: true, chains: [{ panels: ['1,1'], port: { unit: 1, port: 15 } }] });
    const setup: DataSetup = { controller: MX40, screens: { B: createScreenCabling({ data }) } };
    const result = resolveDataCabling([B], setup).screens[0]!;
    const accepted = editData([B], setup, {
      change: (c) => ({ ...c, screens: { B: { ...c.screens.B!, data: acceptPorts(data, result) } } }),
    });
    expect(stored(accepted, 'B')).toEqual(['1.1']);
    expect(checkData(B, resolveDataCabling([B], accepted)).map((f) => f.kind)).not.toContain('port-changed');
  });

  it('gives the edit the ports held by other hand-made plans', () => {
    let setup: DataSetup = routed([A, B], MX);
    for (const id of ['A', 'B']) setup = editData([A, B], setup, { id, chains: (chains) => chains });
    const other = setup.screens.B!.data!.chains[0]!.port!;
    const problems: (string | null)[] = [];
    const after = editData([A, B], setup, {
      id: 'A',
      chains: (chains, available) => {
        const move = moveChainToPort(chains, 0, other, available);
        problems.push(move.problem);
        return move.chains;
      },
    });
    expect(problems).toEqual(['taken']);
    expect(after).toEqual(setup);
  });

  it('leaves a screen without a result automatic', () => {
    const none = routed([A], createControllerSetup());
    expect(editData([A], none, { id: 'A', chains: (chains) => chains })).toEqual(none);
    const result = resolveDataCabling([A], none).screens[0]!;
    expect(toEditedData(none.screens.A!.data!, result)).toBe(none.screens.A!.data);
  });
});

describe('a start unit', () => {
  // Three chains of A and seven of B fill the ten port pairs of unit A
  const small = makeScreen('A', 3, 12);
  const big = makeScreen('B', 7, 12);
  const two = createControllerSetup({ family: 'novastar-mx', backup: true, units: 2 });
  const hand = editData([small, big], routed([small, big], two), { id: 'A', chains: (chains) => chains });

  it('moves all chains of a hand-made screen there', () => {
    const move = moveScreenToUnit([small, big], hand, 'A', 2);
    expect(move.problem).toBeNull();
    expect(move.cabling.screens.A!.data!.startUnit).toBe(2);
    const units = move.cabling.screens.A!.data!.chains.map((c) => (c.port as PortRef).unit);
    expect(new Set(units)).toEqual(new Set([2]));
    const result = resolveDataCabling([small, big], move.cabling);
    expect(checkData(small, result)).toEqual([]);
    expect(checkData(big, result)).toEqual([]);
  });

  it('moves nothing when they do not fit, and says why', () => {
    // Eight chains leave unit B two free pairs, A needs three
    const eight = makeScreen('B', 8, 12);
    const setup = editData([small, eight], routed([small, eight], two), { id: 'A', chains: (chains) => chains });
    const move = moveScreenToUnit([small, eight], setup, 'A', 2);
    expect(move).toMatchObject({ problem: 'ports', needed: 3, free: 2 });
    expect(move.cabling).toEqual(setup);
    expect(formatScreenMove({ ...move, problem: 'ports' }, 2)).toBe('This screen needs 3 ports on unit B, 2 are free.');
    expect(moveScreenToUnit([small, eight], setup, 'A', 3).problem).toBe('no-unit');
  });

  it('only stores the choice for an automatic screen', () => {
    const move = moveScreenToUnit([small, big], routed([small, big], two), 'B', 2);
    expect(move.cabling.screens.B!.data).toMatchObject({ edited: false, startUnit: 2, chains: [] });
  });

  it('names the unit of the chain that did not fit', () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ panels: [`1,${i + 1}`], port: { unit: 1, port: i + 2 } }));
    const own = [{ panels: ['1,1'], port: { unit: 1, port: 1 } }, { panels: ['1,2'], port: null }];
    const setup: DataSetup = {
      controller: two,
      screens: {
        A: createScreenCabling({ data: createDataRouting({ edited: true, startUnit: 1, chains: own }) }),
        B: createScreenCabling({ data: createDataRouting({ edited: true, chains: nine }) }),
      },
    };
    const finding = checkData(small, resolveDataCabling([small, big], setup)).find((f) => f.kind === 'start-unit')!;
    expect(finding).toMatchObject({ unit: 2, partly: true });
    expect(formatStartUnit(finding)).toBe('Unit A has no room for all of this screen, the rest is on unit B.');
  });
});

describe('a plan made without a capacity', () => {
  it('is reported, not crashed on', () => {
    const data = createDataRouting({ edited: true, chains: [{ panels: ['1,1'], port: { unit: 1, port: 1 } }, { panels: ['1,2'], port: null }] });
    const plan = planScreenData(B, data, null);
    const result = assignData([plan, planScreenData(A, createDataRouting(), null)], getCapacity(MX), 1);
    expect(result.screens.map((s) => s.problem)).toEqual(['stale-plan', 'stale-plan']);
    expect(result.screens[0]!.chains.map((c) => c.port)).toEqual([{ unit: 1, port: 1 }, { unit: 1, port: 2 }]);
    expect(result.screens[1]!.unconnected).toHaveLength(18);
  });
});

describe('a change of the power wiring', () => {
  const cabling = (): PowerSetup => ({
    supply: createCablingSetup().supply,
    screens: Object.fromEntries(
      [A, B].map((s) => [s.id, createScreenCabling({ panelPower: RUBY, power: createPowerRouting() })]),
    ),
  });
  const phases = (screens: (typeof A)[], setup: PowerSetup) =>
    resolveProjectPower(screens, setup).screens[1]!.chains.map((c) => [c.circuit, c.phase]);

  it('pins number and phase of a drawn circuit, which stay when another screen grows', () => {
    const setup = editPower([A, B], cabling(), {
      id: 'B',
      chains: (chains) => drawChain(chains, null, ['6,1', '5,1'], { circuit: null, phase: null }).chains,
    });
    const chains = setup.screens.B!.power!.chains;
    expect(chains.every((c) => c.circuit !== null && c.phase !== null)).toBe(true);
    const before = phases([A, B], setup);
    expect(phases([WIDER, B], setup)).toEqual(before);
  });

  it('leaves a screen without a result automatic', () => {
    const none = cabling();
    none.supply = { ...none.supply, voltage: 400 };
    expect(editPower([A, B], none, { id: 'B', chains: (chains) => chains })).toEqual(none);
    const result = resolveProjectPower([A, B], none).screens[1]!;
    expect(toEditedPower(none.screens.B!.power!, result)).toBe(none.screens.B!.power);
  });

  it('names the screens that the phase loads leave out', () => {
    const setup: PowerSetup = cabling();
    setup.screens.B = createScreenCabling({ panelPower: RUBY });
    expect(resolveProjectPower([A, B], setup).missing).toEqual([{ id: 'B', name: 'B' }]);
    expect(resolveProjectPower([A, B], cabling()).missing).toEqual([]);
  });

  it('also names a screen that is only partly fed', () => {
    const setup = editPower([A, B], cabling(), { id: 'B', chains: (chains) => deleteChain(chains, 0) });
    const project = resolveProjectPower([A, B], setup);
    expect(project.screens[1]!.chains.length).toBeGreaterThan(0);
    expect(project.screens[1]!.unconnected.length).toBeGreaterThan(0);
    expect(project.missing).toEqual([{ id: 'B', name: 'B' }]);
  });
});

// The type of a whole project also serves both helpers
const whole: CablingSetup = createCablingSetup();
editData([], whole, {});
editPower([], whole, {});
