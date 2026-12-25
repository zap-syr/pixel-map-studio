import { describe, expect, it } from 'vitest';
import { checkData } from './checks';
import { resolveDataCabling } from './data';
import { CENTER, MX40, routed } from './testScreens';
import { formatPortsChanged } from './text';
import { getDataMessages, getEmptyStage, getStageNotices } from './view';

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
