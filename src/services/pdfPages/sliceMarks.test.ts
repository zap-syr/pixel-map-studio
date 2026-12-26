import { describe, expect, it } from 'vitest';
import { intersectRects } from '../../lib/outputMap/geometry';
import type { Rect } from '../../types/canvas';
import type { Measure } from './sheet';
import { isNear, markSlices, type MarkedSlice, type Side } from './sliceMarks';

const measure: Measure = (text, size) => text.length * size * 0.5;
const drawing = { w: 480, h: 270 };
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

const at = (x: number, y: number, width: number, height: number, side: Side = 'top'): MarkedSlice => ({
  rect: { x, y, width, height },
  side,
  name: 'WALL',
});

/** The same numbers on every run. */
function random(seed: number) {
  let state = seed;
  return (from: number, to: number): number => {
    state = (state * 48271) % 2147483647;
    return from + (state / 2147483647) * (to - from);
  };
}

/** Slices anywhere, many of them on each other. */
function scattered(seed: number): MarkedSlice[] {
  const next = random(seed);
  return Array.from({ length: Math.floor(next(1, 60)) }, () => {
    const width = next(2, next(0, 1) < 0.8 ? 40 : 200);
    const height = next(2, next(0, 1) < 0.8 ? 40 : 150);
    return at(next(0, drawing.w - width), next(0, drawing.h - height), width, height, SIDES[Math.floor(next(0, 4))]);
  });
}

/** Rows of slices of one size, touching or with small gaps, every row shifted: nothing overlaps. */
function packed(seed: number): MarkedSlice[] {
  const next = random(seed);
  const width = next(3, 40);
  const height = next(3, 40);
  const gap = next(0, 1) < 0.5 ? 0 : next(0, 8);
  const list: MarkedSlice[] = [];
  for (let row = 0; row < Math.floor(next(1, 8)); row++) {
    const shift = next(0, 30);
    for (let col = 0; col < Math.floor(next(1, 20)); col++) {
      const x = shift + col * (width + gap);
      const y = 20 + row * (height + gap);
      if (x + width <= drawing.w && y + height <= drawing.h) {
        list.push(at(x, y, width, height, SIDES[Math.floor(next(0, 4))]));
      }
    }
  }
  return list;
}

const contains = (outer: Rect, box: Rect): boolean =>
  box.x >= outer.x - 0.001 &&
  box.y >= outer.y - 0.001 &&
  box.x + box.width <= outer.x + outer.width + 0.001 &&
  box.y + box.height <= outer.y + outer.height + 0.001;

/** What must hold of any layout; `apart` says that no slice overlaps another. */
function check(slices: MarkedSlice[], apart: boolean) {
  const { marks, words, numbersDropped } = markSlices(measure, slices, drawing);
  const page = { x: 0, y: 0, width: drawing.w, height: drawing.h };
  expect(numbersDropped).toBe(marks.length < slices.length);
  expect(new Set(marks.map((m) => m.slice)).size).toBe(marks.length);
  marks.forEach((mark, i) => {
    expect(contains(page, mark.box)).toBe(true);
    for (const other of marks.slice(i + 1)) expect(isNear(mark.box, other.box)).toBe(false);
    for (const word of words) expect(isNear(mark.box, word)).toBe(false);
    const own = slices[mark.slice]!.rect;
    const inOwn = contains(own, mark.box);
    slices.forEach(({ rect }, j) => {
      if (j === mark.slice) return;
      // It lies on no smaller slice that has no number of its own
      const smaller = rect.width * rect.height < own.width * own.height;
      if (smaller && !marks.some((m) => m.slice === j)) expect(isNear(mark.box, rect)).toBe(false);
      // Beside its slice it touches none, and is farther from every other one than from its own
      if (!inOwn) expect(isNear(mark.box, rect, intersectRects(own, rect) ? 0 : 2.9)).toBe(false);
      else if (apart) expect(isNear(mark.box, rect)).toBe(false);
    });
  });
}

describe('markSlices', () => {
  it('never puts a number on another slice, number or words of rows of slices', () => {
    for (let seed = 1; seed <= 400; seed++) check(packed(seed), true);
  });

  it('keeps numbers apart from each other on slices thrown anywhere', () => {
    for (let seed = 1; seed <= 400; seed++) check(scattered(seed), false);
  });

  it('numbers every slice of a row of narrow columns inside it, smaller if need be', () => {
    const columns = Array.from({ length: 30 }, (_, i) => at(i * 9, 50, 9, 60));
    const { marks, numbersDropped } = markSlices(measure, columns, drawing);
    expect(numbersDropped).toBe(false);
    for (const mark of marks) expect(contains(columns[mark.slice]!.rect, mark.box)).toBe(true);
  });

  it('gives up the name where its box would cover the words', () => {
    const name = 'A long screen name';
    const { marks, wordsDropped } = markSlices(measure, [{ ...at(0, 0, 70, 75, 'right'), name }], drawing);
    expect(wordsDropped).toBe(false);
    expect(marks[0]!.svg).toContain('>1</text>');
    expect(marks[0]!.svg).not.toContain('A l');
  });

  it('leaves out the numbers that have no place of their own', () => {
    // A block of panels too small to hold a number: only the outer ones have room beside them
    const block = Array.from({ length: 36 }, (_, i) => at(100 + (i % 6) * 3, 100 + Math.floor(i / 6) * 3, 3, 3));
    const { marks, numbersDropped } = markSlices(measure, block, drawing);
    expect(numbersDropped).toBe(true);
    for (const mark of marks) {
      const { x, y } = block[mark.slice]!.rect;
      expect(x === 100 || x === 115 || y === 100 || y === 115).toBe(true);
    }
  });

  it('drops the words of a slice that lies on others to number those', () => {
    const under = Array.from({ length: 4 }, (_, i) => at(i * 14, 0, 14, 14));
    const { marks, wordsDropped } = markSlices(measure, [...under, at(0, 0, 60, 70)], drawing);
    expect(marks.map((m) => m.slice).sort()).toEqual([0, 1, 2, 3, 4]);
    expect(wordsDropped).toBe(true);
  });

  it('keeps both numbers of stacked slices readable', () => {
    const stacked = markSlices(measure, [at(20, 20, 128, 128), at(20, 20, 128, 128)], drawing);
    expect(stacked.marks.map((m) => m.slice).sort()).toEqual([0, 1]);
    const onTop = markSlices(measure, [at(0, 0, 250, 125), at(118, 55, 14, 14)], drawing);
    expect(onTop.marks).toHaveLength(2);
    // The large slice is labelled away from the small one on it
    expect(isNear(onTop.marks.find((m) => m.slice === 0)!.box, { x: 118, y: 55, width: 14, height: 14 })).toBe(false);
  });
});
