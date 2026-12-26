import { describe, expect, it } from 'vitest';
import { checkData, checkPower } from './checks';
import { resolveDataCabling } from './data';
import { createPowerRouting, createScreenCabling, createSupplySetup } from './defaults';
import { balanceProject, LINE_NAMES, resolvePower } from './power';
import { CENTER, MAIN, MX40, routed, RUBY } from './testScreens';
import { formatNearLimit, formatPortsChanged } from './text';
import {
  getDataMessages, getEmptyStage, getPowerChains, getPowerChip, getPowerMessages, getStageNotices,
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
