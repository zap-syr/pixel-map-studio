import { describe, expect, it } from 'vitest';
import { isWithin } from './contextTarget';

describe('a right click on selected text', () => {
  const lines = [
    { left: 10, top: 10, right: 90, bottom: 26 },
    { left: 0, top: 26, right: 40, bottom: 42 },
  ];

  it('is one inside any of its boxes', () => {
    expect(isWithin(lines, 50, 20)).toBe(true);
    expect(isWithin(lines, 5, 30)).toBe(true);
    expect(isWithin(lines, 60, 30)).toBe(false);
    expect(isWithin([], 0, 0)).toBe(false);
  });
});
