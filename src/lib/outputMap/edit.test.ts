import { describe, expect, it } from 'vitest';
import type { SliceRotation } from '../../types/outputMap';
import { MAX_POSITION_PX } from '../canvasCalc';
import {
  acceptGrid,
  findSlice,
  getDefaultSplit,
  getSplitRange,
  moveSlice,
  NUDGE_BIG_PX,
  NUDGE_PX,
  nudgeSlice,
  removeScreenSlices,
  removeSlice,
  rotateSlice,
  setSlicePosition,
  splitSlice,
} from './edit';
import { getPlacedSlices } from './geometry';
import { getOutputDrawPlan } from './report';
import {
  IMAG_L,
  IMAG_R,
  MAIN,
  SCREENS,
  counter,
  fhd,
  mapOf,
  output,
  overviewMap,
  screen,
  slice,
  uhd,
  warningsMap,
} from './testFixtures';

describe('moving', () => {
  it('nudges by 1 and 10 px in integers and within the limit', () => {
    let map = overviewMap();
    map = nudgeSlice(map, 'a', NUDGE_PX, 0);
    map = nudgeSlice(map, 'a', 0, -NUDGE_BIG_PX);
    expect(findSlice(map, 'a')!.slice).toMatchObject({ x: 1, y: -10 });
    const far = setSlicePosition(map, 'a', 2.6, 1e9, SCREENS);
    expect(findSlice(far, 'a')!.slice).toMatchObject({ x: 3, y: MAX_POSITION_PX });
  });

  it('returns the same map when nothing changes', () => {
    const map = overviewMap();
    expect(setSlicePosition(map, 'a', 0, 0, SCREENS)).toBe(map);
    expect(nudgeSlice(map, 'nothing', 1, 1)).toBe(map);
    expect(moveSlice(map, 'a', 'no output', 0, 0, SCREENS)).toBe(map);
    expect(removeSlice(map, 'nothing')).toBe(map);
    expect(splitSlice(map, 'nothing', { axis: 'column', after: 1 }, SCREENS)).toBeNull();
  });

  it('moves a slice on top of another output', () => {
    const map = moveSlice(overviewMap(), 'a', 'out-2', 10, 20, SCREENS);
    expect(map.outputs.map((o) => o.slices.map((s) => s.id))).toEqual([[], ['b', 'a'], ['l', 'r']]);
    expect(findSlice(map, 'a')!.slice).toMatchObject({ x: 10, y: 20 });
  });

  it('rotates through all four turns around the top-left corner', () => {
    let map = overviewMap();
    const turns: SliceRotation[] = [];
    for (let i = 0; i < 4; i++) {
      map = rotateSlice(map, 'r', SCREENS);
      turns.push(findSlice(map, 'r')!.slice.rotation);
    }
    expect(turns).toEqual([90, 180, 270, 0]);
    expect(findSlice(map, 'r')!.slice.x).toBe(1120);
  });

  it('removes one slice or every slice of a screen', () => {
    expect(removeSlice(overviewMap(), 'a').outputs[0]!.slices).toEqual([]);
    const map = removeScreenSlices(overviewMap(), new Set([MAIN.id, IMAG_L.id]));
    expect(map.outputs.flatMap((o) => o.slices.map((s) => s.id))).toEqual(['r']);
  });
});

describe('splitting', () => {
  // Board 4: MAIN stands whole in OUT 1
  const wide = () => mapOf(uhd(1, [slice('a', MAIN)]), uhd(2));

  it('offers to cut after column 20, what fits the output', () => {
    const out = wide().outputs[0]!;
    const [placed] = getPlacedSlices(out, SCREENS);
    expect(getDefaultSplit(out, placed!)).toEqual({ axis: 'column', after: 20 });
    expect(getSplitRange(placed!.span, 'column')).toEqual({ min: 1, max: 39 });
    expect(getDefaultSplit(out, placed!, 'row')).toEqual({ axis: 'row', after: 5 });
  });

  it('cuts MAIN into two slices of 3840 x 1920 px that stay where their pixels were', () => {
    const result = splitSlice(wide(), 'a', { axis: 'column', after: 20 }, SCREENS, counter())!;
    expect(result.sliceIds).toEqual(['a', 'id-1']);
    const placed = getPlacedSlices(result.map.outputs[0]!, SCREENS);
    expect(placed.map((p) => [p.span.col, p.span.cols, p.rect.x, p.rect.width, p.rect.height])).toEqual([
      [1, 20, 0, 3840, 1920],
      [21, 20, 3840, 3840, 1920],
    ]);
  });

  it('keeps every pixel in place for all rotations, with odd sizes', () => {
    const odd = screen('odd', 5, 3, 7, { panelResY: 11 });
    for (const rotation of [0, 90, 180, 270] as const) {
      const map = mapOf(fhd(1, [slice('a', odd, { x: 13, y: 17, rotation })]));
      const before = getOutputDrawPlan(map.outputs[0]!, [odd]).items[0]!.matrix;
      for (const split of [
        { axis: 'column', after: 2 },
        { axis: 'row', after: 1 },
      ] as const) {
        const result = splitSlice(map, 'a', split, [odd], counter())!;
        const items = getOutputDrawPlan(result.map.outputs[0]!, [odd]).items;
        // The same transform of the screen means every panel is drawn where it was
        expect(items.map((i) => i.matrix)).toEqual([before, before]);
      }
    }
  });

  it('cannot cut one panel or outside the slice', () => {
    const one = screen('one', 1, 1);
    const map = mapOf(uhd(1, [slice('a', one)]));
    expect(splitSlice(map, 'a', { axis: 'column', after: 1 }, [one])).toBeNull();
    expect(getDefaultSplit(map.outputs[0]!, getPlacedSlices(map.outputs[0]!, [one])[0]!)).toBeNull();
    expect(splitSlice(wide(), 'a', { axis: 'column', after: 40 }, SCREENS)).toBeNull();
    expect(splitSlice(wide(), 'a', { axis: 'column', after: 1.5 }, SCREENS)).toBeNull();
  });

  it('offers rows for a slice that is too tall, along the turned side too', () => {
    const tall = screen('tall', 2, 20);
    const out = uhd(1, [slice('a', tall)]);
    expect(getDefaultSplit(out, getPlacedSlices(out, [tall])[0]!)).toEqual({ axis: 'row', after: 11 });
    // Turned, the rows of the screen run across the output
    const turned = fhd(1, [slice('a', tall, { rotation: 90 })]);
    expect(getDefaultSplit(turned, getPlacedSlices(turned, [tall])[0]!)).toEqual({ axis: 'row', after: 10 });
  });

  it('offers the part that fits at every rotation, whichever columns or rows those are', () => {
    const wide = screen('MAIN', 30, 10);
    const tall = screen('T', 4, 15);
    const cases = [
      // At 180 and 270 the higher columns stand at the left or top, at 90 and 180 the higher rows
      { pattern: wide, rotation: 0, split: { axis: 'column', after: 20 } },
      { pattern: wide, rotation: 90, split: { axis: 'column', after: 20 } },
      { pattern: wide, rotation: 180, split: { axis: 'column', after: 10 } },
      { pattern: wide, rotation: 270, split: { axis: 'column', after: 10 } },
      { pattern: tall, rotation: 0, split: { axis: 'row', after: 11 } },
      { pattern: tall, rotation: 90, split: { axis: 'row', after: 4 } },
      { pattern: tall, rotation: 180, split: { axis: 'row', after: 4 } },
      { pattern: tall, rotation: 270, split: { axis: 'row', after: 11 } },
    ] as const;
    for (const { pattern, rotation, split } of cases) {
      const turned = rotation % 180 !== 0;
      // The long side of the screen leaves the output: UHD, stood on end for a turned slice
      const slices = [slice('a', pattern, { rotation })];
      const out = turned ? output(1, 2160, 3840, slices) : uhd(1, slices);
      const offered = getDefaultSplit(out, getPlacedSlices(out, [pattern])[0]!);
      expect(offered).toEqual(split);
      const result = splitSlice(mapOf(out), 'a', offered!, [pattern], counter())!;
      const parts = getPlacedSlices(result.map.outputs[0]!, [pattern]);
      // One of the two parts is inside the output, starting at its corner
      expect(
        parts.filter(
          ({ rect }) =>
            rect.x === 0 && rect.y === 0 && rect.width <= out.width && rect.height <= out.height,
        ),
      ).toHaveLength(1);
    }
  });

  it('cuts off what sticks out at the left', () => {
    const wide = screen('M', 30, 10);
    const out = uhd(1, [slice('a', wide, { x: -1920 })]);
    expect(getDefaultSplit(out, getPlacedSlices(out, [wide])[0]!)).toEqual({ axis: 'column', after: 10 });
  });

  it('halves a slice that no position would explain', () => {
    const huge = screen('huge', 4, 1, 4000);
    const out = fhd(1, [slice('a', huge)]);
    expect(getDefaultSplit(out, getPlacedSlices(out, [huge])[0]!)).toEqual({ axis: 'column', after: 2 });
  });
});

describe('a slice clipped by a shrunk grid', () => {
  // Placed with 10 columns of 100 px, 8 are left
  const eight = screen('S', 8, 1, 100);
  const stale = (rotation: SliceRotation) =>
    mapOf(uhd(1, [slice('s', eight, { cols: 10, grid: { cols: 10, rows: 1 }, x: 40, y: 60, rotation })]));
  const rectOf = (map: ReturnType<typeof stale>) => getPlacedSlices(map.outputs[0]!, [eight])[0]!.rect;

  it('keeps what is left where it was, at every rotation', () => {
    expect([0, 90, 180, 270].map((r) => rectOf(stale(r as SliceRotation)))).toEqual([
      { x: 40, y: 60, width: 800, height: 100 },
      { x: 40, y: 60, width: 100, height: 800 },
      { x: 240, y: 60, width: 800, height: 100 },
      { x: 40, y: 260, width: 100, height: 800 },
    ]);
  });

  it('keeps it there when the new grid is accepted and when it is split', () => {
    for (const rotation of [0, 90, 180, 270] as const) {
      const map = stale(rotation);
      const before = rectOf(map);
      const accepted = acceptGrid(map, eight);
      expect(rectOf(accepted)).toEqual(before);
      expect(findSlice(accepted, 's')!.slice).toMatchObject({ cols: 8, x: before.x, y: before.y });
      const matrix = getOutputDrawPlan(map.outputs[0]!, [eight]).items[0]!.matrix;
      const split = splitSlice(map, 's', { axis: 'column', after: 3 }, [eight], counter())!;
      const items = getOutputDrawPlan(split.map.outputs[0]!, [eight]).items;
      expect(items.map((i) => i.matrix)).toEqual([matrix, matrix]);
    }
  });

  it('keeps the hidden panels through a split: growing the grid brings them back where they were', () => {
    const ten = screen('S', 10, 1, 100);
    for (const rotation of [0, 90, 180, 270] as const) {
      const map = stale(rotation);
      const split = splitSlice(map, 's', { axis: 'column', after: 3 }, [eight], counter())!;
      expect(split.map.outputs[0]!.slices.map((s) => [s.col, s.cols, s.grid])).toEqual([
        [1, 3, { cols: 10, rows: 1 }],
        [4, 7, { cols: 10, rows: 1 }],
      ]);
      const matrix = getOutputDrawPlan(map.outputs[0]!, [ten]).items[0]!.matrix;
      const items = getOutputDrawPlan(split.map.outputs[0]!, [ten]).items;
      expect(items.map((i) => i.matrix)).toEqual([matrix, matrix]);
      expect(items.map((i) => i.source.width)).toEqual([300, 700]);
    }
  });

  it('is moved and turned by the corner that can be seen', () => {
    const map = stale(180);
    expect(rectOf(setSlicePosition(map, 's', 7, 9, [eight]))).toMatchObject({ x: 7, y: 9 });
    expect(rectOf(nudgeSlice(map, 's', 1, 0))).toMatchObject({ x: 241, y: 60 });
    expect(rectOf(moveSlice(map, 's', 'out-1', 240, 60, [eight]))).toEqual(rectOf(map));
    expect(rectOf(rotateSlice(map, 's', [eight]))).toEqual({ x: 240, y: 60, width: 100, height: 800 });
  });
});

describe('acceptGrid', () => {
  it('cuts stale slices down to the current grid and forgets the old one', () => {
    const before = warningsMap();
    const map = acceptGrid(before, IMAG_R);
    expect(findSlice(map, 'r')!.slice).toMatchObject({ rows: 5, grid: { cols: 4, rows: 5 }, x: 600 });
    expect(findSlice(map, 'l')!.slice).toBe(findSlice(before, 'l')!.slice);
    expect(map.outputs[0]).toBe(before.outputs[0]);
    expect(acceptGrid(map, IMAG_R)).toBe(map);
  });

  it('removes a slice with nothing left', () => {
    const shrunk = { ...MAIN, cols: 20 };
    const map = acceptGrid(overviewMap(), shrunk);
    expect(findSlice(map, 'b')).toBeNull();
    expect(findSlice(map, 'a')!.slice.grid).toEqual({ cols: 20, rows: 10 });
  });
});
