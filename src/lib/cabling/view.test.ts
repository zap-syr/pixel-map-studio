import { describe, expect, it } from 'vitest';
import type { PanelKey, PortRef } from '../../types/cabling';
import { checkData, checkPower } from './checks';
import { resolveDataCabling } from './data';
import {
  createControllerSetup, createDataRouting, createPowerRouting, createScreenCabling, createSupplySetup,
} from './defaults';
import { balanceProject, LINE_NAMES, resolvePower, type PowerResult } from './power';
import { CENTER, columns, MAIN, makeScreen, MX40, routed, RUBY } from './testScreens';
import { formatNearLimit, formatPortsChanged } from './text';
import {
  getDataMessages, getEmptyStage, getPowerChains, getPowerChip, getPowerMessages, getPowerMetrics, getStageNotices,
} from './view';

describe('the message of an empty stage', () => {
  it('asks for a chain whenever none is drawn, also on a screen that was routed before', () => {
    expect(getEmptyStage('data', { problem: null }, null, 0)?.text).toBe(
      'Use Auto route, or drag across panels to draw a chain.',
    );
    expect(getEmptyStage('power', null, { limit: null, problem: null }, 0)?.title).toBe('No circuits yet');
  });

  it('is gone once there is a chain', () => {
    expect(getEmptyStage('data', { problem: null }, null, 1)).toBeNull();
  });
});

describe('the power facts of the status bar', () => {
  const totals = { maxW: 17_640, avgW: 8_820 as number | null, weightKg: 680 as number | null };
  const metrics = (patch: Partial<typeof totals> = {}) =>
    getPowerMetrics({ totals: { ...totals, ...patch } as NonNullable<PowerResult['totals']> }, 'metric');

  it('writes max and average short, and says which is which in a tooltip', () => {
    expect(metrics()).toEqual([{ text: '17.6 / 8.8 kW', tooltip: 'Max power / average power' }, '680 kg']);
  });

  it('says what a single figure is', () => {
    expect(metrics({ avgW: null, weightKg: null })).toEqual(['17.6 kW max']);
  });
});

describe('the chips of the status bar', () => {
  it('count the red boxes of the sidebar, not the findings behind them', () => {
    const box = (id: string, tone: 'error' | 'warn') => ({ id, tone, text: id, actions: [] });
    const notices = getStageNotices([], [box('a', 'error'), box('b', 'warn'), box('c', 'error')]);
    expect(notices.map((n) => n.text)).toEqual(['2 errors']);
  });

  it('give one sum of the panels that nothing feeds, also with chains short of a port', () => {
    // 18 columns drawn by hand but the last two, with backup only 10 ports: 6 chains have none
    const chains = Array.from({ length: 16 }, (_, col) => ({
      panels: Array.from({ length: CENTER.rows }, (_, row) => `${row + 1},${col + 1}`),
      port: null,
    }));
    const setup = routed([CENTER], MX40);
    const own = setup.screens[CENTER.id]!;
    setup.screens[CENTER.id] = { ...own, data: { ...own.data!, edited: true, chains } };
    const cabling = resolveDataCabling([CENTER], setup);
    const messages = getDataMessages(CENTER, cabling, checkData(CENTER, cabling), true);
    expect(messages.map((m) => m.text).join(' ')).toContain('36 panels are in chains without a port.');
    expect(getStageNotices(checkData(CENTER, cabling), messages).map((n) => n.text)).toEqual([
      '1 error',
      '48 not connected',
    ]);
  });
});

describe('the names of circuits and lines', () => {
  const oneCircuit = (panels: number) =>
    createScreenCabling({
      panelPower: RUBY,
      power: createPowerRouting({
        edited: true,
        chains: [{ panels: Array.from({ length: panels }, (_, col) => `1,${col + 1}`), circuit: 1, phase: 0 }],
      }),
    });
  const on = (voltage: number, panels: number) => {
    const supply = createSupplySetup({ voltage });
    const cabling = oneCircuit(panels);
    const project = balanceProject([resolvePower(MAIN, cabling, supply)], supply);
    return { supply, cabling, result: project.screens[0]!, project };
  };

  it('names a circuit between two lines by the pair, and the currents by their lines', () => {
    const { supply, result, project } = on(208, 4);
    expect(getPowerChains(result, supply)[0]!.label).toBe('C1 L1-L2');
    expect(getPowerChip(result, 0, supply)).toMatch(/^C1 L1-L2: 4 panels, /);
    // One circuit between L1 and L2 loads these two lines and leaves the third one free
    const [l1, l2, l3] = project.phases!.amps;
    expect(l1).toBeGreaterThan(0);
    expect(l2).toBeCloseTo(l1);
    expect(l3).toBeCloseTo(0);
    expect(LINE_NAMES).toEqual(['L1', 'L2', 'L3']);
  });

  it('names a circuit by its line on 230 V and 120 V', () => {
    for (const voltage of [230, 120]) {
      const { supply, result } = on(voltage, 4);
      expect(getPowerChains(result, supply)[0]!.label).toBe('C1 L1');
    }
  });

  it('names the circuit that is close to its limit', () => {
    const { supply, cabling, result } = on(230, 13);
    const messages = getPowerMessages(result, checkPower(MAIN, result, cabling, supply), supply, 'ROE Ruby');
    expect(messages.map((m) => m.text)).toContain('C1 L1 is above 95% of the limit.');
  });

  it('names several in one line and counts a long rest', () => {
    expect(formatNearLimit(['P1', 'P2', 'P3'])).toBe('P1, P2 and P3 are above 95% of the limit.');
    expect(formatNearLimit(Array.from({ length: 11 }, (_, i) => `P${i + 1}`))).toBe(
      'P1, P2, P3, P4, P5, P6, P7, P8 and 3 more are above 95% of the limit.',
    );
  });
});

describe('the units a message concerns', () => {
  const screen = makeScreen('WALL', 8, 4, { removedPanels: ['1,8'] });
  const said = (chains: { panels: PanelKey[]; port: PortRef | null }[]) => {
    const setup = routed([screen], createControllerSetup({ family: 'novastar-mx', units: 3 }), undefined,
      createDataRouting({ edited: true, chains }));
    const cabling = resolveDataCabling([screen], setup);
    return getDataMessages(screen, cabling, checkData(screen, cabling), false);
  };
  const unitsOf = (messages: ReturnType<typeof said>, text: string) =>
    messages.find((m) => m.text.includes(text))!.units;

  it('are those whose chains or ports it names', () => {
    const messages = said([
      // A panel of this chain is run over by the one of unit C as well
      { panels: columns(4, [1]), port: { unit: 1, port: 1 } },
      { panels: ['1,8', '2,8'], port: { unit: 2, port: 1 } },
      { panels: [...columns(4, [2]), '1,1'], port: { unit: 3, port: 1 } },
      // There is no unit F: the chain gets a port of another one
      { panels: columns(4, [3]), port: { unit: 6, port: 1 } },
    ]);
    expect(unitsOf(messages, 'in two chains')).toEqual([1, 3]);
    expect(unitsOf(messages, 'removed panel')).toEqual([2]);
    expect(unitsOf(messages, 'no unit F')).toContain(6);
    expect(unitsOf(messages, 'no unit F')).toHaveLength(2);
  });

  it('are none for one about the whole screen, and none are kept with a single unit', () => {
    const one = routed([CENTER], MX40);
    const own = one.screens[CENTER.id]!;
    one.screens[CENTER.id] = { ...own, data: { ...own.data!, startUnit: 2 } };
    const cabling = resolveDataCabling([CENTER], one);
    const messages = getDataMessages(CENTER, cabling, checkData(CENTER, cabling), true);
    expect(messages.length).toBeGreaterThan(0);
    for (const message of messages) expect(message.units).toBeUndefined();
  });
});

describe('moved ports', () => {
  const moved = (port: number) => ({
    stored: { unit: 2, port },
    port: port > 2 ? null : { unit: 1, port: port + 10 },
    problem: 'no-unit' as const,
    units: 1,
  });

  it('are said once for all chains', () => {
    expect(formatPortsChanged([moved(1), moved(3)])).toBe(
      '2 chains cannot use the ports of the plan: B-P1 is now on P11 and B-P3 has no port.',
    );
  });

  it('are counted when there are many', () => {
    expect(formatPortsChanged(Array.from({ length: 9 }, (_, i) => moved(i + 1)))).toContain('and 3 more.');
  });
});
