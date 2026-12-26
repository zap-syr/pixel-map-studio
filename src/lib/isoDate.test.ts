import { describe, expect, it } from 'vitest';
import { formatIsoDate } from './isoDate';

describe('formatIsoDate', () => {
  it('writes the local day with two digits of month and day', () => {
    expect(formatIsoDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(formatIsoDate(new Date(2026, 11, 31))).toBe('2026-12-31');
  });
});
