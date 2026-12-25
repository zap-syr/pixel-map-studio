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
    expect(findSlice(setSlicePosition(map, 'a', 2.6, 1e9), 'a')!.slice).toMatchObject({ x: 3, y: MAX_POSITION_PX });
  });

  it('returns the same map when nothing changes', () => {
    const map = overviewMap();
    expect(setSlicePosition(map, 'a', 0, 0)).toBe(map);
    expect(nudgeSlice(map, 'nothing', 1, 1)).toBe(map);
    expect(moveSlice(map, 'a', 'no output', 0, 0)).toBe(map);
    expect(removeSlice(map, 'nothing')).toBe(map);
    expect(splitSlice(map, 'nothing', { axis: 'column', after: 1 }, SCREENS)).toBeNull();
  });

  it('moves a slice on top of another output', () => {
    const map = moveSlice(overviewMap(), 'a', 'out-2', 10, 20);
    expect(map.outputs.map((o) => o.slices.map((s) => s.id))).toEqual([[], ['b', 'a'], ['l', 'r']]);
    expect(findSlice(map, 'a')!.slice).toMatchObject({ x: 10, y: 20 });
  });

  it('rotates through all four turns around the top-left corner', () => {
    let map = overviewMap();
    const turns: SliceRotation[] = [];
    for (let i = 0; i < 4; i++) {
      map = rotateSlice(map, 'r');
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

  it('halves a slice that no position would explain', () => {
    const huge = screen('huge', 4, 1, 4000);
    const out = fhd(1, [slice('a', huge)]);
    expect(getDefaultSplit(out, getPlacedSlices(out, [huge])[0]!)).toEqual({ axis: 'column', after: 2 });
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
