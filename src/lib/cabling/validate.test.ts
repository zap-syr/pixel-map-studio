import { describe, expect, it } from 'vitest';
import { isCount, isPanelKey, isPhase, isPortRef } from './validate';

describe('stored values', () => {
  it('takes whole numbers from 1 as unit, port and start unit', () => {
    expect([1, 40].every(isCount)).toBe(true);
    expect([0, -1, 1.5, NaN, Infinity, '1', null].some(isCount)).toBe(false);
    expect(isPortRef({ unit: 1, port: 2 })).toBe(true);
    expect([{ unit: 0, port: 1 }, { unit: 1 }, null, 'A-P1'].some(isPortRef)).toBe(false);
  });

  it('takes phases 0 to 2', () => {
    expect([0, 1, 2].every(isPhase)).toBe(true);
    expect([-1, 3, 0.5, '0', null].some(isPhase)).toBe(false);
  });

  it('takes panel keys only as they are written', () => {
    expect(['1,1', '10,200'].every(isPanelKey)).toBe(true);
    expect(['01,2', '1.5,2', '0,1', '1, 2', '1,2,3', '', 12].some(isPanelKey)).toBe(false);
  });
});
