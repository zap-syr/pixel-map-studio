import { describe, expect, it } from 'vitest';
import {
  COMPACT_FRAME_SPACING,
  getDropFrame,
  getFitScale,
  getFrameAt,
  layoutFrames,
  toOutputPoint,
  toStageRect,
  zoomLayout,
} from './layout';
import { fhd, overviewMap, uhd } from './testFixtures';

const nine = [...Array.from({ length: 8 }, (_, i) => fhd(i + 1)), uhd(9)];
const rounded = (value: number) => Math.round(value * 10) / 10;

describe('layoutFrames', () => {
  it('puts the three frames of board 1 next to each other in one scale', () => {
    const layout = layoutFrames(overviewMap().outputs, 0.105, 1100);
    expect(layout.rows).toEqual([['out-1', 'out-2', 'out-3']]);
    expect(layout.frames.map((f) => [rounded(f.rect.x), f.rect.y, rounded(f.rect.width), rounded(f.rect.height)])).toEqual(
      [
        [0, 24, 403.2, 226.8],
        [431.2, 24, 403.2, 226.8],
        [862.4, 24, 201.6, 113.4],
      ],
    );
    expect(layout.frames[0]!.header).toMatchObject({ x: 0, y: 0, height: 24 });
    expect(rounded(layout.width)).toBe(1064);
    expect(rounded(layout.height)).toBe(250.8);
  });

  it('wraps the nine outputs of board 7 into rows of four', () => {
    const layout = layoutFrames(nine, 171 / 1920, 720, COMPACT_FRAME_SPACING);
    expect(layout.rows.map((r) => r.length)).toEqual([4, 4, 1]);
    const at = (i: number) => {
      const { rect } = layout.frames[i]!;
      return [Math.round(rect.x), Math.round(rect.y), Math.round(rect.width)];
    };
    // The boards have the first frame at 360, 120
    expect([at(0), at(1), at(3), at(4), at(8)]).toEqual([
      [0, 20, 171],
      [183, 20, 171],
      [549, 20, 171],
      [0, 148, 171],
      [0, 276, 342],
    ]);
  });

  it('keeps the rows when zoomed', () => {
    const fit = layoutFrames(nine, 171 / 1920, 720, COMPACT_FRAME_SPACING);
    const zoomed = zoomLayout(fit, nine, 0.5, COMPACT_FRAME_SPACING);
    expect(zoomed.rows).toEqual(fit.rows);
    expect(zoomed.frames[0]!.rect.width).toBe(960);
    expect(zoomed.scale).toBe(0.5);
  });

  it('gives a frame wider than the stage its own row, and handles no outputs', () => {
    expect(layoutFrames([uhd(1), uhd(2)], 1, 100).rows).toEqual([['out-1'], ['out-2']]);
    expect(layoutFrames([], 1, 100)).toMatchObject({ frames: [], rows: [], width: 0, height: 0 });
  });
});

describe('getFitScale', () => {
  it('keeps board 1 in one row and gives board 7 three rows at about 9%', () => {
    const one = getFitScale(overviewMap().outputs, { width: 1064, height: 900 });
    expect(one).toBeCloseTo(0.105, 3);
    const scale = getFitScale(nine, { width: 720, height: 560 }, COMPACT_FRAME_SPACING);
    expect(Math.round(scale * 100)).toBe(9);
    expect(layoutFrames(nine, scale, 720, COMPACT_FRAME_SPACING).rows).toHaveLength(3);
  });

  it('always fits, never passes the maximum', () => {
    const scale = getFitScale(nine, { width: 300, height: 200 }, COMPACT_FRAME_SPACING);
    const layout = layoutFrames(nine, scale, 300, COMPACT_FRAME_SPACING);
    expect(layout.width).toBeLessThanOrEqual(300.5);
    expect(layout.height).toBeLessThanOrEqual(200.5);
    expect(getFitScale([fhd(1)], { width: 10_000, height: 10_000 })).toBe(1);
    expect(getFitScale([], { width: 100, height: 100 })).toBe(1);
    expect(getFitScale(nine, { width: 1, height: 1 })).toBeGreaterThan(0);
  });
});

describe('hit testing and conversion', () => {
  const layout = layoutFrames(overviewMap().outputs, 0.5, 5000);
  const [first, second] = layout.frames;

  it('finds the frame under a point, header included', () => {
    expect(getFrameAt(layout, { x: 10, y: 30 })).toBe(first);
    expect(getFrameAt(layout, { x: second!.rect.x + 1, y: 2 })).toBe(second);
    expect(getFrameAt(layout, { x: first!.rect.width + 5, y: 30 })).toBeNull();
  });

  it('converts between stage and output pixels', () => {
    const stage = toStageRect(second!, layout.scale, { x: 384, y: 100, width: 3648, height: 1920 });
    expect(stage).toEqual({ x: second!.rect.x + 192, y: second!.rect.y + 50, width: 1824, height: 960 });
    expect(toOutputPoint(second!, layout.scale, stage)).toEqual({ x: 384, y: 100 });
  });

  it('drops into the frame under the pointer, else the most covered one, else nowhere', () => {
    const dragged = { x: first!.rect.width - 10, y: 30, width: 200, height: 100 };
    expect(getDropFrame(layout, { x: 10, y: 30 }, dragged)).toBe(first);
    const gap = first!.rect.width + 5;
    expect(getDropFrame(layout, { x: gap, y: 30 }, dragged)).toBe(second);
    expect(getDropFrame(layout, { x: -500, y: -500 }, { x: -600, y: -600, width: 50, height: 50 })).toBeNull();
  });
});
