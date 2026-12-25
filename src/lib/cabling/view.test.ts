import { describe, expect, it } from 'vitest';
import { formatPortsChanged } from './text';
import { getEmptyStage } from './view';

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
