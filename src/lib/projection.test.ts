import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import {
  autoOverlap,
  blendRamp,
  fittedPxPatch,
  getFittedPx,
  getGridStep,
  getProjectorColor,
  getProjectorName,
  getSurfaceMetrics,
  getSurfaceNotices,
  getThrowDistance,
  hasSpill,
  modePatch,
  renameProjector,
  sizePatch,
  splitPatch,
  suggestGrid,
  SURFACE_LIMITS,
  throwRatioFor,
} from './projection';

const surface = (overrides: Partial<SurfaceConfig> = {}) => createDefaultSurface({ id: 's', ...overrides });
/** A surface of the given size at the given height in px. */
const sized = (widthM: number, heightM: number, heightPx = 1080) =>
  surface({ widthM, heightM, pxPerM: heightPx / heightM });
const split = (widthM: number, heightM: number, across: number, down: number, extra: Partial<SurfaceConfig> = {}) =>
  surface({ widthM, heightM, mode: 'projectors', gridChosen: true, across, down, ...extra });
const codes = (s: SurfaceConfig) => getSurfaceNotices(s).map((n) => n.code);

describe('simple resolution', () => {
  it('fits 25 x 6 m at a height of 1000 px', () => {
    const m = getSurfaceMetrics(sized(25, 6, 1000));
    expect([m.width, m.height]).toEqual([4167, 1000]);
    expect(m.surface).toEqual({ x: 0, y: 0, width: 4167, height: 1000 });
    expect(m.crops).toHaveLength(1);
    expect([m.spillXM, m.spillYM, m.overlapX, m.overlapY]).toEqual([0, 0, 0, 0]);
  });

  it('does not jump when the fit is switched', () => {
    let s = surface({ widthM: 50, heightM: 1 });
    s = { ...s, ...fittedPxPatch(s, 'width', 1920), fit: 'width' };
    for (const fit of ['height', 'density', 'width'] as const) s = { ...s, ...modePatch(s, fit) };
    expect(s.fit).toBe('width');
    expect(getFittedPx(s, 'width')).toBe(1920);
    expect(getFittedPx(s, 'height')).toBe(38);
  });

  it('keeps the pixels of the fitted side when the size changes, or the density', () => {
    const base = surface({ widthM: 10, heightM: 4 });
    const after = (s: SurfaceConfig, patch: { widthM?: number; heightM?: number }) =>
      getSurfaceMetrics({ ...s, ...sizePatch(s, patch) });
    expect(after(base, { heightM: 7 }).height).toBe(1080);
    expect(after({ ...base, fit: 'width' }, { widthM: 33 }).width).toBe(2700);
    // The other side does not change the density
    expect(sizePatch(base, { widthM: 20 })).toEqual({ widthM: 20 });
    expect(sizePatch({ ...base, fit: 'density' }, { heightM: 8 })).toEqual({ heightM: 8 });
  });

  it('keeps the fitted side also while projectors are shown, and restores it afterwards', () => {
    let s = sized(18, 4.5);
    s = { ...s, ...modePatch(s, 'projectors') };
    s = { ...s, ...sizePatch(s, { heightM: 6 }) };
    s = { ...s, ...modePatch(s, 'height') };
    expect(s.mode).toBe('simple');
    expect(getSurfaceMetrics(s).height).toBe(1080);
  });
});

describe('projectors', () => {
  it('blends three WUXGA projectors on 18 x 4.5 m without spill', () => {
    const m = getSurfaceMetrics(split(18, 4.5, 3, 1));
    expect(m.overlap).toBeCloseTo(0.25);
    expect([m.overlapX, m.overlapY, m.width, m.height]).toEqual([480, 0, 4800, 1200]);
    expect(m.mPerPx).toBeCloseTo(0.00375);
    expect(m.outputWidthM).toBeCloseTo(7.2);
    expect(m.crops.map((c) => c.x)).toEqual([0, 1440, 2880]);
    expect(m.spillXM).toBeCloseTo(0);
    expect(m.spillYM).toBeCloseTo(0);
  });

  it('spills 0.72 m left and right on each side with a manual overlap of 15%', () => {
    const s = split(18, 4.5, 3, 1, { autoOverlap: false, overlap: 0.15 });
    const m = getSurfaceMetrics(s);
    expect([m.width, m.height]).toEqual([5184, 1200]);
    expect(m.spillXM).toBeCloseTo(0.72);
    expect(m.spillYM).toBeCloseTo(0);
    expect(m.surface.x).toBeCloseTo(192);
    expect(getSurfaceNotices(s, m)).toEqual([{ code: 'spill', axis: 'x', spillM: m.spillXM }]);
  });

  it('gives the reference resolutions', () => {
    const two = getSurfaceMetrics(split(14, 4.4, 2, 1, { projectorRes: 'fhd' }));
    expect([two.width, two.height]).toEqual([3436, 1080]);
    const four = getSurfaceMetrics(split(12, 7.5, 2, 2));
    expect([four.width, four.height, four.autoFit]).toEqual([3552, 2220, 'any']);
    expect(four.crops[3]).toMatchObject({ index: 3, col: 1, row: 1, x: 1632, y: 1020, width: 1920, height: 1200 });
  });

  it('has no overlap with one projector and can use a custom resolution', () => {
    const m = getSurfaceMetrics(split(10, 4, 1, 1, { autoOverlap: false, overlap: 0.3 }));
    expect([m.overlap, m.overlapX, m.overlapY, m.autoFit]).toEqual([0, 0, 0, 'single']);
    const custom = getSurfaceMetrics(split(10, 4, 1, 1, { projectorRes: 'custom', customW: 1000, customH: 400 }));
    expect([custom.width, custom.height]).toEqual([1000, 400]);
  });

  it('falls back to 15% when no overlap from 5 to 50% fits', () => {
    expect(autoOverlap(2, 1, 1920, 1200, 18, 4.5)).toEqual({ overlap: 0.15, fit: 'none' });
    expect(autoOverlap(1, 1, 1920, 1200, 18, 4.5)).toEqual({ overlap: 0, fit: 'single' });
  });

  it('suggests a grid on the first switch and keeps it later', () => {
    const s = surface({ widthM: 18, heightM: 4.5 });
    expect(suggestGrid(s)).toEqual({ across: 3, down: 1 });
    expect(modePatch(s, 'projectors')).toEqual({ mode: 'projectors', gridChosen: true, across: 3, down: 1 });
    expect(modePatch({ ...s, gridChosen: true }, 'projectors')).toEqual({ mode: 'projectors', gridChosen: true });
  });

  it('splits into at least two, also when a grid of 1 x 1 was chosen', () => {
    const one = surface({ widthM: 18, heightM: 4.5, gridChosen: true, across: 1, down: 1 });
    expect(splitPatch(one)).toEqual({ mode: 'projectors', gridChosen: true, across: 3, down: 1 });
    expect(splitPatch({ ...one, down: 2 })).toEqual({ mode: 'projectors', gridChosen: true });
    // Chosen by hand in Surfaces it stays
    expect(modePatch(one, 'projectors')).toEqual({ mode: 'projectors', gridChosen: true });
  });

  it('names and colors the projectors', () => {
    let names = renameProjector({}, 1, '  Left ');
    expect(getProjectorName({ projectorNames: names }, 1)).toBe('Left');
    expect(getProjectorName({ projectorNames: names }, 0)).toBe('PJ 1');
    names = renameProjector(names, 1, 'PJ 2');
    expect(names).toEqual({});
    expect(renameProjector({ 0: 'A' }, 0, '  ')).toEqual({});

    const s = split(12, 7.5, 2, 2);
    expect([0, 1, 2, 3].map((i) => getProjectorColor(s, i))).toEqual(['blue', 'orange', 'magenta', 'cyan']);
    expect(getProjectorColor({ ...s, projectorColors: false }, 1)).toBe('blue');
    expect(getProjectorColor({ ...s, mode: 'simple', colorTheme: 'teal' }, 1)).toBe('teal');
  });

  it('converts between throw ratio and distance', () => {
    const s = split(18, 4.5, 3, 1);
    const m = getSurfaceMetrics(s);
    expect(getThrowDistance(s, m)).toBeCloseTo(8.64);
    expect(throwRatioFor(14.4, m)).toBeCloseTo(2);
    expect(throwRatioFor(1000, m)).toBe(15);
    expect(throwRatioFor(0.01, m)).toBe(0.2);
  });
});

describe('grid step and ramps', () => {
  it('draws a round multiple of a cell that would be too small', () => {
    const s = surface({ widthM: 100, heightM: 100, cellM: 0.05, fit: 'density', pxPerM: 10 });
    expect(getGridStep(s, getSurfaceMetrics(s))).toBe(10);
    expect(getSurfaceNotices(s)[0]).toMatchObject({ code: 'cellTooSmall', cellM: 0.05, cellPx: 0.5, drawnStepM: 0.5 });
    expect(getGridStep(surface(), getSurfaceMetrics(surface()))).toBe(1);
  });

  it('measures the smallest cell against one projector, not the whole image', () => {
    const cases = [
      split(30, 6, 8, 1, { cellM: 0.05 }),
      split(40, 8, 8, 1, { cellM: 0.05, projectorRes: 'uhd' }),
      split(60, 15, 6, 2, { cellM: 0.1, projectorRes: 'uhd' }),
    ];
    for (const s of cases) {
      expect(getGridStep(s, getSurfaceMetrics(s))).toBe(1);
      expect(codes(s)).not.toContain('cellTooSmall');
    }
  });

  it('adds up to 1 with the fade of the neighbor', () => {
    for (const curve of ['linear', 'smooth', 'steep'] as const) {
      expect([blendRamp(curve, 0), blendRamp(curve, 1)]).toEqual([0, 1]);
      for (let t = 0; t <= 1; t += 0.05) expect(blendRamp(curve, t) + blendRamp(curve, 1 - t)).toBeCloseTo(1);
    }
    expect(blendRamp('steep', 0.25)).toBeLessThan(blendRamp('smooth', 0.25));
  });
});

describe('notices', () => {
  it('stays silent for a clean surface', () => {
    expect(codes(surface())).toEqual([]);
    expect(codes(split(18, 4.5, 3, 1))).toEqual([]);
    expect(hasSpill(0.004, 1)).toBe(false);
    expect(hasSpill(0.03, 20)).toBe(false);
  });

  it('reports a side above the export limit', () => {
    const s = surface({ fit: 'density', pxPerM: 2000 });
    expect(getSurfaceNotices(s)).toEqual([
      { code: 'tooLarge', width: 20000, height: 8000, maxSide: 16384, outputsExportable: false },
    ]);
    const big = split(10, 4, 8, 1, { projectorRes: 'uhd' });
    expect(getSurfaceNotices(big)[0]).toMatchObject({ code: 'tooLarge', outputsExportable: true });
  });

  it('reports the missing auto fit with a hint', () => {
    expect(getSurfaceNotices(split(18, 4.5, 2, 1))[0]).toMatchObject({ code: 'noAutoOverlap', hint: 'addAcross' });
    expect(getSurfaceNotices(split(4, 4, 3, 1))[0]).toMatchObject({ code: 'noAutoOverlap', hint: 'fewerAcrossOrAddRow' });
    expect(getSurfaceNotices(split(30, 2, 1, 2))[0]).toMatchObject({ code: 'noAutoOverlap', hint: 'addAcross' });
    expect(getSurfaceNotices(split(2, 30, 1, 2))[0]).toMatchObject({ code: 'noAutoOverlap', hint: 'addRow' });
  });

  it('reports a narrow or wide overlap and ramps that are off', () => {
    const manual = (overlap: number, blendRamps = true) =>
      codes(split(18, 4.5, 3, 1, { autoOverlap: false, overlap, blendRamps }));
    expect(manual(0, false)).toContain('overlapNarrow');
    expect(manual(0, false)).not.toContain('rampsOff');
    expect(manual(0.45, false)).toEqual(expect.arrayContaining(['overlapWide', 'rampsOff']));
    expect(manual(0.45)).not.toContain('rampsOff');
  });
});

describe('extremes', () => {
  const finite = (value: unknown): boolean =>
    typeof value === 'number'
      ? Number.isFinite(value)
      : typeof value !== 'object' || value === null || Object.values(value).every(finite);
  const { sizeM, across, down, customPx, overlap } = SURFACE_LIMITS;

  it('never gives NaN, Infinity or an empty image', () => {
    const sizes: [number, number][] = [
      [sizeM.min, sizeM.min],
      [sizeM.max, sizeM.max],
      [sizeM.min, sizeM.max],
      [sizeM.max, sizeM.min],
      [50, 1],
      [1, 20],
    ];
    const grids: [number, number][] = [
      [1, 1],
      [across.max, 1],
      [1, down.max],
      [across.max, down.max],
    ];
    const surfaces = sizes.flatMap(([w, h]) => [
      surface({ widthM: w, heightM: h }),
      surface({ widthM: w, heightM: h, fit: 'density', pxPerM: SURFACE_LIMITS.pxPerM.min }),
      surface({ widthM: w, heightM: h, fit: 'density', pxPerM: SURFACE_LIMITS.pxPerM.max }),
      ...grids.flatMap(([n, m]) => [
        split(w, h, n, m),
        split(w, h, n, m, { autoOverlap: false, overlap: overlap.max, projectorRes: 'custom', customW: customPx.min, customH: customPx.max }),
      ]),
    ]);
    for (const s of surfaces) {
      const m = getSurfaceMetrics(s);
      expect(finite(m)).toBe(true);
      expect(finite(getSurfaceNotices(s, m))).toBe(true);
      expect(Math.min(m.width, m.height, m.outputWidthM, m.outputHeightM)).toBeGreaterThan(0);
      const grid = suggestGrid(s);
      expect(grid.across * grid.down).toBeGreaterThan(1);
    }
  });
});
