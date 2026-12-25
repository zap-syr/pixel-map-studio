import { describe, expect, it } from 'vitest';
import { analyzeOutputMap, getCompleteScreensText } from './checks';
import {
  CENTER,
  IMAG_L,
  IMAG_R,
  MAIN,
  SCREENS,
  fhd,
  mapOf,
  overviewMap,
  screen,
  slice,
  uhd,
  warningsMap,
} from './testFixtures';

const texts = (...args: Parameters<typeof analyzeOutputMap>) => analyzeOutputMap(...args).checks.map((c) => c.text);

describe('checks of board 5', () => {
  const analysis = analyzeOutputMap(warningsMap(), SCREENS);

  it('lists errors, warnings and notes with the texts of the board', () => {
    expect(analysis.checks.map((c) => `${c.level}: ${c.text}`)).toEqual([
      'error: OUT 2: MAIN is 192 px outside the output',
      'error: OUT 3: IMAG R overlaps IMAG L by 200 x 1000 px',
      'warning: MAIN: columns 39-40 are in no slice (20 panels)',
      'warning: IMAG R: the grid was 4 x 6 when it was placed, it is 4 x 5 now',
      'note: MAIN: column 20 is in two slices (10 panels)',
      'note: CENTER is not placed',
    ]);
    expect(analysis.counts).toEqual({ error: 2, warning: 2, note: 2 });
    expect(new Set(analysis.checks.map((c) => c.id)).size).toBe(6);
  });

  it('gives the screens the states of the board', () => {
    expect(Object.fromEntries(analysis.screens)).toEqual({
      MAIN: 'partly',
      CENTER: 'not-placed',
      'IMAG L': 'placed',
      'IMAG R': 'check',
    });
  });

  it('points at the output and the slices to select', () => {
    expect(analysis.checks[1]).toMatchObject({ outputId: 'out-3', sliceIds: ['r', 'l'] });
    expect(analysis.checks[2]).toMatchObject({ sliceIds: ['a', 'b'] });
  });
});

describe('other boards', () => {
  it('board 1 has one note', () => {
    const analysis = analyzeOutputMap(overviewMap(), SCREENS);
    expect(analysis.checks.map((c) => c.text)).toEqual(['CENTER is not placed']);
    expect(analysis.screens.get('MAIN')).toBe('placed');
  });

  it('board 4: a screen too wide for the output, then two complete slices', () => {
    const wide = mapOf(uhd(1, [slice('a', MAIN)]), uhd(2));
    expect(texts(wide, [MAIN])).toEqual(['OUT 1: MAIN is 3840 px outside the output']);
    expect(analyzeOutputMap(wide, [MAIN]).screens.get('MAIN')).toBe('check');
    expect(getCompleteScreensText(wide, [MAIN])).toBeNull();
    expect(texts(overviewMap(), [MAIN])).toEqual([]);
    expect(getCompleteScreensText(overviewMap(), SCREENS)).toBe('every panel of MAIN is in one slice');
  });
});

describe('edge cases', () => {
  it('has nothing to say about an empty map and no screens', () => {
    expect(analyzeOutputMap(mapOf(), [])).toEqual({
      checks: [],
      counts: { error: 0, warning: 0, note: 0 },
      screens: new Map(),
    });
  });

  it('reports every side that leaves the output', () => {
    const map = mapOf(fhd(1, [slice('a', IMAG_L, { x: -5 })]), fhd(2, [slice('b', IMAG_R, { y: 90 })]));
    expect(texts(map, [IMAG_L, IMAG_R])).toEqual([
      'OUT 1: IMAG L is 5 px outside the output',
      'OUT 2: IMAG R is 10 px outside the output',
    ]);
  });

  it('does not count touching slices as overlapping, and names two parts of one screen', () => {
    const half = (id: string, x: number) => slice(id, IMAG_L, { cols: 2, col: x === 0 ? 1 : 3, x });
    expect(texts(mapOf(fhd(1, [half('a', 0), half('b', 400)])), [IMAG_L])).toEqual([]);
    expect(texts(mapOf(fhd(1, [half('a', 0), half('b', 200)])), [IMAG_L])).toEqual([
      'OUT 1: IMAG L, columns 3-4 overlaps IMAG L, columns 1-2 by 200 x 1000 px',
    ]);
  });

  it('counts holes as covered by nothing to show', () => {
    const holed = screen('H', 3, 3, 100, { removedPanels: ['1,3', '2,3', '3,3'] });
    const map = mapOf(fhd(1, [slice('a', holed, { cols: 2 })]));
    expect(texts(map, [holed])).toEqual([]);
    expect(analyzeOutputMap(map, [holed]).screens.get('H')).toBe('placed');
  });

  it('accepts a slice of only holes: it shows nothing and covers no panel', () => {
    const holed = screen('H', 2, 1, 100, { removedPanels: ['1,2'] });
    const holes = slice('b', holed, { col: 2, cols: 1, x: 500 });
    expect(texts(mapOf(fhd(1, [slice('a', holed, { cols: 1 }), holes])), [holed])).toEqual([]);
    const analysis = analyzeOutputMap(mapOf(fhd(1, [holes])), [holed]);
    expect(analysis.checks.map((c) => c.text)).toEqual(['H: column 1 is in no slice (1 panel)']);
    expect(analysis.screens.get('H')).toBe('partly');
  });

  it('describes rows, blocks and scattered panels', () => {
    const grid = screen('G', 4, 4, 100);
    const uncovered = (...slices: Parameters<typeof fhd>[1] & object) => texts(mapOf(fhd(1, slices)), [grid]);
    expect(uncovered(slice('a', grid, { rows: 2 }))).toEqual(['G: rows 3-4 are in no slice (8 panels)']);
    expect(uncovered(slice('a', grid, { rows: 3 }))).toEqual(['G: row 4 is in no slice (4 panels)']);
    expect(uncovered(slice('a', grid, { cols: 2 }), slice('b', grid, { col: 3, cols: 2, rows: 2, x: 200 }))).toEqual([
      'G: columns 3-4, rows 3-4 are in no slice (4 panels)',
    ]);
    expect(uncovered(slice('a', grid, { cols: 3, rows: 3 }))).toEqual(['G: 7 panels are in no slice']);
  });

  it('says several when more than two slices show a panel', () => {
    const map = mapOf(
      fhd(1, [slice('a', IMAG_L)]),
      fhd(2, [slice('b', IMAG_L)]),
      fhd(3, [slice('c', IMAG_L, { cols: 1 })]),
    );
    expect(texts(map, [IMAG_L])).toEqual(['IMAG L: columns 1-4 are in several slices (20 panels)']);
  });

  it('does not count slices over a hole', () => {
    const holed = screen('H', 3, 1, 100, { removedPanels: ['1,1'] });
    const map = mapOf(
      uhd(1, [
        slice('a', holed, { cols: 2 }),
        slice('b', holed, { cols: 2, x: 300 }),
        slice('c', holed, { cols: 1, x: 600 }),
      ]),
    );
    expect(texts(map, [holed])).toContain('H: column 2 is in two slices (1 panel)');
  });

  it('keeps a screen removable when its grid shrank below all its slices', () => {
    const shrunk = { ...MAIN, cols: 20 };
    const map = mapOf(uhd(1, [slice('b', MAIN, { col: 21, cols: 20 })]));
    const analysis = analyzeOutputMap(map, [shrunk]);
    expect(analysis.screens.get('MAIN')).toBe('check');
    expect(analysis.checks.map((c) => c.kind)).toEqual(['uncovered', 'grid-changed']);
  });

  it('reports a grid that grew', () => {
    const grown = { ...IMAG_L, rows: 6 };
    const analysis = analyzeOutputMap(mapOf(fhd(1, [slice('a', IMAG_L)])), [grown]);
    expect(analysis.checks.map((c) => c.text)).toEqual([
      'IMAG L: row 6 is in no slice (4 panels)',
      'IMAG L: the grid was 4 x 5 when it was placed, it is 4 x 6 now',
    ]);
    expect(analysis.screens.get('IMAG L')).toBe('partly');
  });

  it('ignores slices of deleted screens', () => {
    expect(texts(warningsMap(), [CENTER])).toEqual(['CENTER is not placed']);
  });

  it('has no note for a screen with every panel removed', () => {
    const gone = screen('X', 1, 1, 100, { removedPanels: ['1,1'] });
    expect(texts(mapOf(fhd(1)), [gone])).toEqual([]);
  });
});
