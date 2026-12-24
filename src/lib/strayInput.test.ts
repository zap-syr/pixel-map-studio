import { describe, expect, it } from 'vitest';
import { ARM_MS, isStrayClick, isStrayKey, judgeMouse, NO_PRESS, type PressMemory } from './strayInput';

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

describe('presses on a dialog', () => {
  const press = (memory: PressMemory, sinceOpenMs: number, clicks = 1) =>
    judgeMouse(memory, { down: true, sinceOpenMs, clicks });
  const release = (memory: PressMemory, sinceOpenMs: number, clicks = 1) =>
    judgeMouse(memory, { down: false, sinceOpenMs, clicks });

  it('swallows the click of an early press, however late the button is let go', () => {
    const early = press(NO_PRESS, 100);
    expect(early.stray).toBe(true);
    expect(release(early.memory, ARM_MS + 500).stray).toBe(true);
  });

  it('does not count an early press as the start of a double click', () => {
    const second = press(release(press(NO_PRESS, 100).memory, 150).memory, ARM_MS + 50, 2);
    expect(second.stray).toBe(true);
    expect(release(second.memory, ARM_MS + 100, 2).stray).toBe(true);
  });

  it('takes a press made after the dialog had opened, and a click by a key after a stray press', () => {
    const own = press(NO_PRESS, ARM_MS);
    expect(own.stray).toBe(false);
    expect(release(own.memory, ARM_MS + 80).stray).toBe(false);
    expect(release(press(NO_PRESS, 100).memory, ARM_MS, 0).stray).toBe(false);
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

  it('ignores Enter pressed before opening, as when the page was busy', () => {
    expect(isStrayKey({ sinceOpenMs: -6000, key: 'Enter', repeat: false })).toBe(true);
  });

  it('lets other keys pass', () => {
    expect(isStrayKey({ sinceOpenMs: 0, key: 'Escape', repeat: false })).toBe(false);
    expect(isStrayKey({ sinceOpenMs: 5000, key: 'Tab', repeat: true })).toBe(false);
  });
});
