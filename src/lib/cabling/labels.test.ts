import { describe, expect, it } from 'vitest';
import { placeLabels, sizeLabels, type Rect } from './labels';

const rect = (x: number, y: number, width = 20, height = 10): Rect => ({ x, y, width, height });

describe('sizeLabels', () => {
  it('keeps the full size where the panel has room', () => {
    const sizes = sizeLabels({ width: 56, height: 56 }, 1, 50, 36);
    expect(sizes.row).toEqual({ scale: 1, upright: false, short: false });
    expect(sizes.side).toEqual(sizes.row);
    expect(sizes.inside).toEqual(sizes.row);
  });

  it('shrinks a row of labels, then stands them upright, then leaves them out', () => {
    expect(sizeLabels({ width: 41, height: 41 }, 1, 50, 36).row).toEqual({ scale: 0.8, upright: false, short: false });
    expect(sizeLabels({ width: 23, height: 23 }, 1, 50, 36).row).toEqual({ scale: 1, upright: true, short: false });
    expect(sizeLabels({ width: 12, height: 12 }, 1, 50, 36).row).toBeNull();
  });

  it('never stands a side label upright: it goes when the panel is too low for it', () => {
    expect(sizeLabels({ width: 56, height: 17 }, 1, 50, 36).side).toEqual({ scale: 0.8, upright: false, short: false });
    expect(sizeLabels({ width: 56, height: 14 }, 1, 50, 36).side).toBeNull();
  });

  it('takes the short text inside a panel before it stands it upright', () => {
    const sizes = sizeLabels({ width: 31, height: 40 }, 1, 50, 36);
    expect(sizes.inside).toEqual({ scale: 30 / 36, upright: false, short: true });
  });
});

describe('placeLabels', () => {
  it('takes the next place when one is held by another label, and none when all are', () => {
    const placed = placeLabels(
      [
        { owner: 0, candidates: [rect(0, 0)] },
        { owner: 0, candidates: [rect(5, 0), rect(0, 20)] },
        { owner: 1, candidates: [rect(0, 0), rect(0, 20)] },
      ],
      [],
    );
    expect(placed).toEqual([rect(0, 0), rect(0, 20), null]);
  });

  it('keeps off the end of another chain, not off its own', () => {
    const ends = [{ owner: 1, rect: rect(100, 100, 10, 10) }];
    expect(placeLabels([{ owner: 0, candidates: [rect(95, 100)] }], ends)).toEqual([null]);
    expect(placeLabels([{ owner: 1, candidates: [rect(95, 100)] }], ends)).toEqual([rect(95, 100)]);
  });

  it('finds what lies across the borders of its buckets, and lets labels touch', () => {
    const placed = placeLabels(
      [
        { owner: 0, candidates: [rect(50, 50, 40, 40)] },
        { owner: 1, candidates: [rect(85, 85)] },
        { owner: 2, candidates: [rect(90, 50)] },
      ],
      [],
    );
    expect(placed.map(Boolean)).toEqual([true, false, true]);
  });
});
