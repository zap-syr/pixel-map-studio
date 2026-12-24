import { describe, expect, it } from 'vitest';
import { ARM_MS, isStrayClick, isStrayKey } from './strayInput';

describe('stray clicks', () => {
  it('ignores every click right after opening', () => {
    expect(isStrayClick({ sinceOpenMs: 90, clicks: 1, ownPress: true })).toBe(true);
    expect(isStrayClick({ sinceOpenMs: ARM_MS, clicks: 1, ownPress: true })).toBe(false);
  });

  it('ignores the rest of a slow double click that began before', () => {
    expect(isStrayClick({ sinceOpenMs: 600, clicks: 2, ownPress: false })).toBe(true);
    expect(isStrayClick({ sinceOpenMs: 600, clicks: 2, ownPress: true })).toBe(false);
  });
});

describe('stray keys', () => {
  it('ignores Enter and Space when held or right after opening', () => {
    for (const key of ['Enter', ' ']) {
      expect(isStrayKey({ sinceOpenMs: 5000, key, repeat: true })).toBe(true);
      expect(isStrayKey({ sinceOpenMs: 100, key, repeat: false })).toBe(true);
      expect(isStrayKey({ sinceOpenMs: ARM_MS, key, repeat: false })).toBe(false);
    }
  });

  it('lets other keys pass', () => {
    expect(isStrayKey({ sinceOpenMs: 0, key: 'Escape', repeat: false })).toBe(false);
    expect(isStrayKey({ sinceOpenMs: 5000, key: 'Tab', repeat: true })).toBe(false);
  });
});
