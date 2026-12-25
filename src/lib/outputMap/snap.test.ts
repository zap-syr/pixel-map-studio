import { describe, expect, it } from 'vitest';
import { getDropPosition, snapSlicePosition } from './snap';

const output = { width: 1920, height: 1080 };
const imagL = { x: 0, y: 0, width: 800, height: 1000 };
const at = (x: number, y: number) => ({ x, y, width: 1000, height: 800 });

describe('getDropPosition', () => {
  const size = { width: 800, height: 1000 };

  it('centers on the pointer inside the output', () => {
    expect(getDropPosition({ x: 960, y: 540 }, size, output)).toEqual({ x: 560, y: 40 });
    expect(getDropPosition({ x: 10, y: 1070 }, size, output)).toEqual({ x: 0, y: 80 });
  });

  it('starts at 0 where the screen is larger than the output', () => {
    expect(getDropPosition({ x: 960, y: 540 }, { width: 7680, height: 1000 }, output)).toEqual({ x: 0, y: 40 });
  });
});

describe('snapSlicePosition', () => {
  it('snaps to the neighbor as on board 3', () => {
    expect(snapSlicePosition(at(806, 7), output, [imagL], 16)).toEqual({
      x: 800,
      y: 0,
      verticalGuides: [800],
      horizontalGuides: [0],
    });
  });

  it('snaps to the far edges of the output', () => {
    expect(snapSlicePosition(at(912, 270), output, [], 16)).toMatchObject({ x: 920, y: 280 });
  });

  it('does not snap with its center or to the center of others', () => {
    // Center of the dragged slice at the right edge of IMAG L
    expect(snapSlicePosition(at(303, 100), output, [imagL], 16)).toMatchObject({ x: 303, verticalGuides: [] });
    // Left edge at the center of IMAG L
    expect(snapSlicePosition(at(403, 100), output, [imagL], 16).verticalGuides).toEqual([]);
  });

  it('only rounds with Alt', () => {
    expect(snapSlicePosition(at(806.4, 7.6), output, [imagL], 16, false)).toMatchObject({
      x: 806,
      y: 8,
      verticalGuides: [],
      horizontalGuides: [],
    });
  });

  it('gives whole pixels when nothing is near', () => {
    expect(snapSlicePosition(at(100.5, 200.2), output, [], 4)).toMatchObject({ x: 101, y: 200 });
  });
});
