import { describe, expect, it } from 'vitest';
import {
  CSS_PX_PER_PT,
  PAGE_GAP,
  clampScroll,
  currentPage,
  fitWidthZoom,
  layoutPages,
  scrollAfterZoom,
  visiblePageRange,
} from './pdfView';

// 100 x 60 px pages at 100%
const size = { width: 100 / CSS_PX_PER_PT, height: 60 / CSS_PX_PER_PT };
const five = layoutPages(Array.from({ length: 5 }, () => size), 1);

describe('layoutPages', () => {
  it('stacks the pages with gaps around them', () => {
    expect(five.pages.map((p) => Math.round(p.top))).toEqual([16, 92, 168, 244, 320]);
    expect(Math.round(five.height)).toBe(396);
    expect(Math.round(five.width)).toBe(100 + 2 * PAGE_GAP);
  });

  it('is empty without pages', () => {
    expect(layoutPages([], 1).height).toBe(0);
  });
});

describe('fitWidthZoom', () => {
  it('fills the width minus the padding with the widest page', () => {
    expect(fitWidthZoom([size], 200 + 2 * PAGE_GAP)).toBeCloseTo(2);
    expect(fitWidthZoom([], 500)).toBe(1);
    expect(fitWidthZoom([size], 0)).toBe(1);
  });
});

describe('visiblePageRange', () => {
  it('returns the pages in view with their neighbors', () => {
    expect(visiblePageRange(five, 0, 80)).toEqual({ first: 0, last: 1 });
    expect(visiblePageRange(five, 170, 40)).toEqual({ first: 1, last: 3 });
    expect(visiblePageRange(five, 170, 40, 0)).toEqual({ first: 2, last: 2 });
    expect(visiblePageRange(layoutPages([], 1), 0, 80)).toBeNull();
  });
});

describe('currentPage', () => {
  it('is the page that takes most of the view', () => {
    expect(currentPage(five, 0, 100)).toBe(1);
    expect(currentPage(five, 60, 100)).toBe(2);
  });

  it('is the last page at the end of the document', () => {
    expect(currentPage(five, five.height - 200, 200)).toBe(5);
    expect(currentPage(five, 0, 1000)).toBe(1);
    expect(currentPage(layoutPages([], 1), 0, 100)).toBe(0);
  });
});

describe('scrollAfterZoom', () => {
  it('keeps the point under the anchor inside its page', () => {
    const double = layoutPages(Array.from({ length: 5 }, () => size), 2);
    // The middle of page 3 at the anchor stays there
    const scrollTop = (five.pages[2]?.top ?? 0) + 30 - 10;
    expect(scrollAfterZoom(five, double, scrollTop, 10)).toBeCloseTo((double.pages[2]?.top ?? 0) + 60 - 10);
  });
});

describe('clampScroll', () => {
  it('limits the position to the content, for example after pages disappeared', () => {
    expect(clampScroll(900, 400, 100)).toBe(300);
    expect(clampScroll(-5, 400, 100)).toBe(0);
    expect(clampScroll(50, 80, 100)).toBe(0);
  });
});
