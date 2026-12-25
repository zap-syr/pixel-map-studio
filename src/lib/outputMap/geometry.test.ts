import { describe, expect, it } from 'vitest';
import {
  findPlacedSlices,
  getOutsideRects,
  getOverlapRects,
  getPlacedSlice,
  getPlacedSlices,
  getScreenTopSide,
  getSliceAt,
  getSliceDetails,
  getSliceLabel,
  getSliceSpan,
  getSliceTitle,
  isGridChanged,
  rotateClockwise,
  rotateSubRect,
} from './geometry';
import { IMAG_L, IMAG_R, MAIN, SCREENS, fhd, overviewMap, rotatedMap, screen, slice } from './testFixtures';

describe('source and destination', () => {
  it('computes the halves of board 1', () => {
    const [first, second] = overviewMap().outputs.map((o) => getPlacedSlices(o, SCREENS)[0]!);
    expect(first!.source).toEqual({ x: 0, y: 0, width: 3840, height: 1920 });
    expect(second!.source).toEqual({ x: 3840, y: 0, width: 3840, height: 1920 });
    expect(second!.rect).toEqual({ x: 0, y: 0, width: 3840, height: 1920 });
  });

  it('swaps the destination size at 90 and 270 degrees', () => {
    const [, turned] = getPlacedSlices(rotatedMap().outputs[0]!, SCREENS);
    expect(turned!.source).toEqual({ x: 0, y: 0, width: 800, height: 1000 });
    expect(turned!.rect).toEqual({ x: 800, y: 0, width: 1000, height: 800 });
    expect(getPlacedSlice(slice('s', IMAG_R, { rotation: 270 }), IMAG_R)!.rect.width).toBe(1000);
    expect(getPlacedSlice(slice('s', IMAG_R, { rotation: 180 }), IMAG_R)!.rect.width).toBe(800);
  });

  it('cycles the rotation and names the side of the screen top', () => {
    expect([0, 90, 180, 270].map((r) => rotateClockwise(r as 0 | 90 | 180 | 270))).toEqual([90, 180, 270, 0]);
    expect([0, 90, 180, 270].map((r) => getScreenTopSide(r as 0 | 90 | 180 | 270))).toEqual([
      'top',
      'right',
      'bottom',
      'left',
    ]);
  });

  it('rotates a part of an odd sized picture', () => {
    const size = { width: 7, height: 5 };
    const part = { x: 1, y: 2, width: 3, height: 1 };
    expect(rotateSubRect(part, size, 0)).toEqual(part);
    expect(rotateSubRect(part, size, 90)).toEqual({ x: 2, y: 1, width: 1, height: 3 });
    expect(rotateSubRect(part, size, 180)).toEqual({ x: 3, y: 2, width: 3, height: 1 });
    expect(rotateSubRect(part, size, 270)).toEqual({ x: 2, y: 3, width: 1, height: 3 });
  });

  it('clips a slice that reaches beyond the grid, without changing the stored one', () => {
    const stale = slice('s', IMAG_R, { rows: 6, grid: { cols: 4, rows: 6 } });
    expect(getSliceSpan(stale, IMAG_R)).toEqual({ col: 1, row: 1, cols: 4, rows: 5 });
    expect(stale.rows).toBe(6);
    expect(isGridChanged(stale, IMAG_R)).toBe(true);
    expect(getSliceSpan(slice('s', MAIN, { col: 41, cols: 1 }), MAIN)).toBeNull();
  });

  it('leaves out slices of screens that are gone', () => {
    const out = fhd(1, [slice('x', screen('gone', 1, 1)), slice('l', IMAG_L)]);
    expect(getPlacedSlices(out, SCREENS).map((p) => p.slice.id)).toEqual(['l']);
  });

  it('works for a single panel', () => {
    const one = screen('one', 1, 1, 1);
    expect(getPlacedSlice(slice('s', one, { rotation: 90 }), one)!.rect).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('labels', () => {
  const span = (col: number, cols: number, row = 1, rows = 10) => ({ col, cols, row, rows });

  it('names the slices as on the boards', () => {
    expect(getSliceLabel(span(1, 20), MAIN)).toBe('MAIN, columns 1-20');
    expect(getSliceLabel(span(21, 20), MAIN)).toBe('MAIN, columns 21-40');
    expect(getSliceLabel(span(20, 19), MAIN)).toBe('MAIN, columns 20-38');
    expect(getSliceLabel(span(1, 10, 1, 5), MAIN)).toBe('MAIN 1-10, rows 1-5');
    expect(getSliceLabel(span(31, 10, 6, 5), MAIN)).toBe('MAIN 31-40, rows 6-10');
    expect(getSliceLabel(span(1, 40, 6, 5), MAIN)).toBe('MAIN, rows 6-10');
    expect(getSliceLabel(span(5, 1), MAIN)).toBe('MAIN, column 5');
    expect(getSliceLabel(span(1, 40), MAIN)).toBe('MAIN');
  });

  it('titles the selection with both ranges', () => {
    expect(getSliceTitle({ col: 1, row: 1, cols: 4, rows: 5 }, IMAG_R)).toBe('IMAG R, columns 1-4, rows 1-5');
    expect(getSliceTitle({ col: 1, row: 1, cols: 1, rows: 1 }, screen('', 1, 1))).toBe('Untitled, column 1, row 1');
  });
});

describe('what the stage shows of a slice', () => {
  const size = { width: 1920, height: 1080 };

  it('gives the parts outside the output without overlaps', () => {
    expect(getOutsideRects({ x: 0, y: 0, width: 1920, height: 1080 }, size)).toEqual([]);
    expect(getOutsideRects({ x: -10, y: -20, width: 2000, height: 1140 }, size)).toEqual([
      { x: -10, y: -20, width: 10, height: 1140 },
      { x: 1920, y: -20, width: 70, height: 1140 },
      { x: 0, y: -20, width: 1920, height: 20 },
      { x: 0, y: 1080, width: 1920, height: 40 },
    ]);
    expect(getOutsideRects({ x: 3000, y: 0, width: 100, height: 100 }, size)).toEqual([
      { x: 3000, y: 0, width: 100, height: 100 },
    ]);
  });

  it('gives what each pair of rectangles shares', () => {
    const left = { x: 0, y: 0, width: 800, height: 1000 };
    const right = { x: 600, y: 0, width: 800, height: 1000 };
    expect(getOverlapRects([left, right])).toEqual([{ x: 600, y: 0, width: 200, height: 1000 }]);
    // Edges that only touch share nothing
    expect(getOverlapRects([left, { ...right, x: 800 }, { x: 0, y: 1000, width: 100, height: 100 }])).toEqual([]);
    expect(getOverlapRects([left, right, { x: 700, y: -50, width: 10, height: 100 }])).toEqual([
      { x: 600, y: 0, width: 200, height: 1000 },
      { x: 700, y: 0, width: 10, height: 50 },
      { x: 700, y: 0, width: 10, height: 50 },
    ]);
  });

  it('says the size and place, or the rotation', () => {
    const map = rotatedMap();
    const [left, right] = findPlacedSlices(map, SCREENS, ['r', 'l']);
    expect(getSliceDetails(left!)).toEqual(['800 x 1000 at 0, 0', 'at 0, 0']);
    expect(getSliceDetails(right!)).toEqual(['rotated 90 clockwise']);
    expect(right!.output.name).toBe('OUT 3');
  });
});

describe('getSliceAt', () => {
  it('finds the topmost slice under a point', () => {
    const out = fhd(1, [slice('l', IMAG_L), slice('r', IMAG_R, { x: 600 })]);
    expect(getSliceAt(out, SCREENS, { x: 700, y: 10 })!.slice.id).toBe('r');
    expect(getSliceAt(out, SCREENS, { x: 10, y: 10 })!.slice.id).toBe('l');
    expect(getSliceAt(out, SCREENS, { x: 1400, y: 10 })).toBeNull();
  });
});
