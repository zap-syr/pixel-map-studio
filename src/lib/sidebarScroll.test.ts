import { describe, expect, it } from 'vitest';
import { getRestoredTop, NO_SIDEBAR_SCROLL } from './sidebarScroll';

describe('getRestoredTop', () => {
  it('restores the scroll of the same project', () => {
    expect(getRestoredTop({ epoch: 2, top: 340 }, 2)).toBe(340);
  });

  it('starts a replaced project at the top', () => {
    expect(getRestoredTop({ epoch: 2, top: 340 }, 3)).toBe(0);
  });

  it('starts at the top before anything was scrolled', () => {
    expect(getRestoredTop(NO_SIDEBAR_SCROLL, 0)).toBe(0);
  });
});
