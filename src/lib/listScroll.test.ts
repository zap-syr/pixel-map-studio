import { describe, expect, it } from 'vitest';
import { getScrollIntoList, revealInList } from './listScroll';

const list = { top: 100, bottom: 300 };

const box = (top: number, bottom: number) => ({ getBoundingClientRect: () => ({ top, bottom }) });

describe('revealInList', () => {
  it('adds the needed distance to scrollTop', () => {
    const el = { ...box(100, 300), scrollTop: 50 };
    revealInList(el, box(290, 326));
    expect(el.scrollTop).toBe(76);
  });

  it('ignores a missing row', () => {
    const el = { ...box(100, 300), scrollTop: 50 };
    revealInList(el, null);
    expect(el.scrollTop).toBe(50);
  });
});

describe('getScrollIntoList', () => {
  it('does not scroll to a row that is visible', () => {
    expect(getScrollIntoList(list, { top: 100, bottom: 136 })).toBe(0);
    expect(getScrollIntoList(list, { top: 264, bottom: 300 })).toBe(0);
  });

  it('scrolls down just enough for a row below', () => {
    expect(getScrollIntoList(list, { top: 280, bottom: 316 })).toBe(16);
  });

  it('scrolls up just enough for a row above', () => {
    expect(getScrollIntoList(list, { top: 80, bottom: 116 })).toBe(-20);
  });
});
