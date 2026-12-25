import { describe, expect, it } from 'vitest';
import type { OutputMap } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { analyzeOutputMap } from './checks';
import { getCoverage, getScreenSlices } from './coverage';
import { getPlacedSlices, getSliceLabel } from './geometry';
import { addScreen, autoPlace, findFreePlace, getUnplacedSpans, placeScreenAt } from './place';
import {
  CENTER,
  IMAG_L,
  IMAG_R,
  MAIN,
  SCREENS,
  counter,
  fhd,
  mapOf,
  output,
  screen,
  slice,
  uhd,
} from './testFixtures';

const summary = (map: OutputMap, patterns: readonly PatternConfig[]) =>
  map.outputs.map((o) =>
    getPlacedSlices(o, patterns).map((p) => `${getSliceLabel(p.span, p.pattern)} @ ${p.rect.x},${p.rect.y}`),
  );

/** Every existing panel in exactly one slice, nothing overlapping, nothing outside. */
function expectClean(map: OutputMap, patterns: readonly PatternConfig[]) {
  expect(analyzeOutputMap(map, patterns).checks).toEqual([]);
  for (const pattern of patterns) {
    const { existing, counts } = getCoverage(pattern, getScreenSlices(map, pattern.id));
    expect(existing.every((exists, i) => !exists || counts[i] === 1)).toBe(true);
  }
}

const festival = () => mapOf(...Array.from({ length: 8 }, (_, i) => fhd(i + 1)), uhd(9));

describe('findFreePlace', () => {
  const size = { width: 100, height: 100 };

  it('takes the topmost, then leftmost place', () => {
    expect(findFreePlace(size, [], 100, 100)).toEqual({ x: 0, y: 0 });
    const blockers = [{ x: 0, y: 0, width: 60, height: 50 }];
    expect(findFreePlace(size, blockers, 40, 50)).toEqual({ x: 60, y: 0 });
    expect(findFreePlace(size, blockers, 41, 50)).toEqual({ x: 0, y: 50 });
    expect(findFreePlace(size, blockers, 41, 51)).toBeNull();
    expect(findFreePlace(size, [], 101, 1)).toBeNull();
  });

  it('copes with blockers that reach outside', () => {
    expect(findFreePlace(size, [{ x: -50, y: -50, width: 60, height: 60 }], 90, 100)).toEqual({ x: 10, y: 0 });
  });
});

describe('addScreen', () => {
  it('takes the first output with a free place', () => {
    const map = mapOf(uhd(1, [slice('a', MAIN, { cols: 20 })]), fhd(2, [slice('l', IMAG_L)]));
    const result = addScreen(map, SCREENS, IMAG_R.id, counter());
    expect(result.sliceIds).toEqual(['id-1']);
    expect(summary(result.map, SCREENS)).toEqual([['MAIN, columns 1-20 @ 0,0'], ['IMAG L @ 0,0', 'IMAG R @ 800,0']]);
  });

  it('puts a screen that fits nowhere at the top-left of the first empty output (board 4)', () => {
    const result = addScreen(mapOf(uhd(1, [slice('l', IMAG_L)]), uhd(2)), SCREENS, MAIN.id, counter());
    expect(summary(result.map, SCREENS)[1]).toEqual(['MAIN @ 0,0']);
    const full = addScreen(mapOf(fhd(1, [slice('l', IMAG_L)])), SCREENS, CENTER.id, counter());
    expect(summary(full.map, SCREENS)).toEqual([['IMAG L @ 0,0', 'CENTER @ 0,0']]);
  });

  it('adds only what a partly placed screen lacks', () => {
    const map = mapOf(uhd(1, [slice('a', MAIN, { cols: 20 })]), uhd(2));
    const result = addScreen(map, SCREENS, MAIN.id, counter());
    expect(summary(result.map, SCREENS)[1]).toEqual(['MAIN, columns 21-40 @ 0,0']);
    expect(addScreen(result.map, SCREENS, MAIN.id).map).toBe(result.map);
  });

  it('does nothing without outputs or for an unknown screen', () => {
    const empty = mapOf();
    expect(addScreen(empty, SCREENS, MAIN.id).map).toBe(empty);
    const map = mapOf(fhd(1));
    expect(addScreen(map, SCREENS, 'gone').map).toBe(map);
  });
});

describe('placeScreenAt', () => {
  it('drops the whole screen at the point, even outside', () => {
    const result = placeScreenAt(mapOf(uhd(1)), SCREENS, MAIN.id, 'out-1', { x: 10.4, y: 0 }, counter());
    expect(summary(result.map, SCREENS)).toEqual([['MAIN @ 10,0']]);
  });

  it('keeps several missing parts in place relative to each other', () => {
    const map = mapOf(uhd(1, [slice('a', MAIN, { col: 11, cols: 20 })]), uhd(2));
    const result = placeScreenAt(map, SCREENS, MAIN.id, 'out-2', { x: 0, y: 5 }, counter());
    expect(summary(result.map, SCREENS)[1]).toEqual(['MAIN, columns 1-10 @ 0,5', 'MAIN, columns 31-40 @ 5760,5']);
  });
});

describe('getUnplacedSpans', () => {
  const spans = (pattern: PatternConfig, ...slices: ReturnType<typeof slice>[]) =>
    getUnplacedSpans(getCoverage(pattern, slices));

  it('keeps holes inside a screen that is not placed at all', () => {
    const corner = screen('C', 4, 4, 100, { removedPanels: ['1,1', '1,2', '1,3', '2,1'] });
    expect(spans(corner)).toEqual([{ col: 1, row: 1, cols: 4, rows: 4 }]);
  });

  it('cuts what is left into blocks without placed panels', () => {
    const grid = screen('G', 4, 4, 100);
    expect(spans(grid, slice('a', grid, { col: 2, row: 2, cols: 2, rows: 2 }))).toEqual([
      { col: 1, row: 1, cols: 4, rows: 1 },
      { col: 1, row: 2, cols: 1, rows: 3 },
      { col: 4, row: 2, cols: 1, rows: 3 },
      { col: 2, row: 4, cols: 2, rows: 1 },
    ]);
    expect(spans(grid, slice('a', grid))).toEqual([]);
  });
});

describe('autoPlace', () => {
  it('arranges the nine outputs of board 7', () => {
    const result = autoPlace(festival(), SCREENS, counter());
    expect(result.unplaced).toEqual([]);
    expect(result.sliceIds).toHaveLength(11);
    expect(summary(result.map, SCREENS)).toEqual([
      ['MAIN 1-10, rows 1-5 @ 0,0'],
      ['MAIN 11-20, rows 1-5 @ 0,0'],
      ['MAIN 21-30, rows 1-5 @ 0,0'],
      ['MAIN 31-40, rows 1-5 @ 0,0'],
      ['MAIN 1-10, rows 6-10 @ 0,0'],
      ['MAIN 11-20, rows 6-10 @ 0,0'],
      ['MAIN 21-30, rows 6-10 @ 0,0'],
      ['MAIN 31-40, rows 6-10 @ 0,0'],
      ['CENTER @ 0,0', 'IMAG L @ 0,1152', 'IMAG R @ 800,1152'],
    ]);
    expectClean(result.map, SCREENS);
  });

  it('halves MAIN over the UHD outputs of board 1 and reports that CENTER has no room', () => {
    const result = autoPlace(mapOf(uhd(1), uhd(2), fhd(3)), SCREENS, counter());
    expect(summary(result.map, SCREENS)).toEqual([
      ['MAIN, columns 1-20 @ 0,0'],
      ['MAIN, columns 21-40 @ 0,0'],
      ['IMAG L @ 0,0', 'IMAG R @ 800,0'],
    ]);
    expect(result.unplaced).toEqual([{ patternId: 'CENTER', panels: 108, reason: 'no-room' }]);
  });

  it('never moves or removes what is there, and places nothing twice', () => {
    const map = mapOf(uhd(1, [slice('r', IMAG_R, { x: 1500, y: 600, rotation: 90 })]), uhd(2), uhd(3), uhd(4));
    const result = autoPlace(map, SCREENS, counter());
    expect(result.map.outputs[0]!.slices[0]).toBe(map.outputs[0]!.slices[0]);
    expectClean(result.map, SCREENS);
    const again = autoPlace(result.map, SCREENS);
    expect(again.map).toBe(result.map);
    expect(again.unplaced).toEqual([]);
  });

  it('is deterministic', () => {
    expect(autoPlace(festival(), SCREENS, counter())).toEqual(autoPlace(festival(), SCREENS, counter()));
  });

  it('does not cut a screen that fits an output', () => {
    const map = mapOf(uhd(1, [slice('c', CENTER)]), fhd(2), fhd(3));
    // 3840 x 1152: only the UHD output is wide enough, and CENTER is in it
    const wide = screen('W', 20, 6);
    const result = autoPlace(map, [CENTER, wide], counter());
    expect(result.sliceIds).toEqual([]);
    expect(result.unplaced).toEqual([{ patternId: 'W', panels: 120, reason: 'no-room' }]);
  });

  it('places as much as it can when there are not enough outputs', () => {
    const result = autoPlace(mapOf(fhd(1), fhd(2)), [MAIN], counter());
    expect(result.sliceIds).toHaveLength(2);
    expect(result.unplaced).toEqual([{ patternId: 'MAIN', panels: 300, reason: 'no-room' }]);
  });

  it('tells why nothing was placed', () => {
    expect(autoPlace(mapOf(), [MAIN]).unplaced).toEqual([{ patternId: 'MAIN', panels: 400, reason: 'no-outputs' }]);
    const huge = screen('P', 2, 1, 4000);
    expect(autoPlace(mapOf(uhd(1)), [huge]).unplaced).toEqual([
      { patternId: 'P', panels: 2, reason: 'panel-too-large' },
    ]);
  });

  it('cuts a screen larger than the output in both directions, leaving out pieces of only holes', () => {
    // Pieces of 2 x 2 panels; the top right one has no panel
    const holed = screen('H', 4, 4, 500, { removedPanels: ['1,3', '1,4', '2,3', '2,4'] });
    const outputs = mapOf(fhd(1), fhd(2), fhd(3));
    const result = autoPlace(outputs, [holed], counter());
    expect(result.sliceIds).toHaveLength(3);
    expectClean(result.map, [holed]);
  });

  it('puts cut pieces into the smaller outputs, so a screen that stays whole keeps the large one', () => {
    const uhdFirst = mapOf(uhd(1), ...Array.from({ length: 8 }, (_, i) => fhd(i + 2)));
    const result = autoPlace(uhdFirst, SCREENS, counter());
    expect(result.unplaced).toEqual([]);
    expect(summary(result.map, SCREENS)[0]).toEqual(['CENTER @ 0,0', 'IMAG L @ 0,1152', 'IMAG R @ 800,1152']);
    expectClean(result.map, SCREENS);
  });

  it('places the whole screens first when the cut ones would leave them no room', () => {
    const map = mapOf(uhd(1), uhd(2), ...Array.from({ length: 8 }, (_, i) => fhd(i + 3)));
    const result = autoPlace(map, SCREENS, counter());
    expect(result.unplaced).toEqual([]);
    expectClean(result.map, SCREENS);
  });

  it('cuts the rest of a cut screen again in the same run', () => {
    // 3200 x 2400: the UHD takes 5 rows, the last row is halved into the Full HD output
    const big = screen('B', 8, 6, 400);
    const result = autoPlace(mapOf(fhd(1), uhd(2)), [big], counter());
    expect(result.unplaced).toEqual([]);
    expectClean(result.map, [big]);
    expect(autoPlace(result.map, [big]).map).toBe(result.map);
  });

  it('has nothing left to do on a second run', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % limit;
    };
    for (let run = 0; run < 1500; run++) {
      const screens = Array.from({ length: 1 + random(3) }, (_, i) =>
        screen(`S${i}`, 1 + random(24), 1 + random(12), 100 * (1 + random(4))),
      );
      const outputs = Array.from({ length: 1 + random(5) }, (_, i) => (random(2) ? fhd(i + 1) : uhd(i + 1)));
      const result = autoPlace(mapOf(...outputs), screens, counter());
      const again = autoPlace(result.map, screens, counter('again'));
      expect(again.sliceIds).toEqual([]);
      expect(again.unplaced).toEqual(result.unplaced);
    }
  });

  it('completes a partly placed screen, also with single panel screens', () => {
    const one = screen('1', 1, 1, 1);
    const map = mapOf(uhd(1, [slice('a', MAIN, { col: 1, cols: 7, rows: 3 })]), ...[2, 3, 4, 5].map((n) => uhd(n)));
    const result = autoPlace(map, [MAIN, one], counter());
    expect(result.unplaced).toEqual([]);
    expectClean(result.map, [MAIN, one]);
  });

  it('keeps everything in order for many mixed screens and is fast enough', () => {
    const screens = Array.from({ length: 60 }, (_, i) => {
      const cols = 1 + ((i * 7) % 23);
      const rows = 1 + ((i * 5) % 11);
      return screen(`S${i}`, cols, rows, 64 + ((i * 3) % 5) * 32);
    });
    const outputs = Array.from({ length: 32 }, (_, i) => (i % 2 ? fhd(i + 1) : uhd(i + 1)));
    const started = performance.now();
    const result = autoPlace(mapOf(...outputs), screens, counter());
    expect(performance.now() - started).toBeLessThan(1000);
    expect(result.unplaced).toEqual([]);
    expectClean(result.map, screens);
  });

  it('stays fast when nearly nothing finds room', () => {
    const screens = Array.from({ length: 60 }, (_, i) => screen(`S${i}`, 100, 100, 128));
    const outputs = Array.from({ length: 32 }, (_, i) => output(i + 1, 1920, 1080));
    const started = performance.now();
    const result = autoPlace(mapOf(...outputs), screens, counter());
    expect(performance.now() - started).toBeLessThan(3000);
    expect(result.unplaced.length).toBeGreaterThan(50);
    const placedChecks = analyzeOutputMap(result.map, screens).checks;
    expect(placedChecks.filter((c) => c.level === 'error')).toEqual([]);
  });

  it('leaves every panel in exactly one slice, whatever holes and earlier slices there are', () => {
    // A small linear congruential generator, so a failure can be repeated
    let seed = 1;
    const random = (limit: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % limit;
    };
    for (let run = 0; run < 60; run++) {
      const screens = Array.from({ length: 1 + random(4) }, (_, i) => {
        const cols = 1 + random(14);
        const rows = 1 + random(9);
        const removedPanels: string[] = [];
        for (let row = 1; row <= rows; row++) {
          for (let col = 1; col <= cols; col++) if (random(4) === 0) removedPanels.push(`${row},${col}`);
        }
        return screen(`S${run}-${i}`, cols, rows, 100 + random(300), { removedPanels });
      });
      const first = screens[0]!;
      const col = 1 + random(first.cols);
      const row = 1 + random(first.rows);
      const block = { col, row, cols: 1 + random(Math.min(4, first.cols - col + 1)), rows: 1 };
      const map = mapOf(uhd(1, [slice('a', first, block)]), ...Array.from({ length: 40 }, (_, i) => uhd(i + 2)));
      const result = autoPlace(map, screens, counter());
      expect(result.unplaced).toEqual([]);
      expectClean(result.map, screens);
    }
  });

  it('works for custom stripes and outputs smaller than a panel of another screen', () => {
    const result = autoPlace(mapOf(output(1, 100, 100), output(2, 7680, 256)), [screen('L', 40, 1)], counter());
    expect(summary(result.map, [screen('L', 40, 1)])).toEqual([[], ['L @ 0,0']]);
  });
});
