import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import type { Box } from './patternGeometry';
import { blendRamp, getSurfaceMetrics } from './projection';
import {
  fitText,
  getCenterLayout,
  getCrossColor,
  getCrossLines,
  getGridAxes,
  getInnerBox,
  getLabelObstacles,
  getOverlapZones,
  getTextBox,
  getProjectionLogoBox,
  getProjectionMarkPlace,
  getProjectorLabels,
  getRampStops,
  getScaleLayout,
  getSeamZones,
  projectorsDiffer,
  type Measure,
} from './projectionLayout';

const measure: Measure = (text, size) => text.length * size * 0.6;

const surface = (overrides: Partial<SurfaceConfig> = {}) => createDefaultSurface({ id: 's', ...overrides });
/** 25 x 6 m at a height of 1000 px. */
const stage = (overrides: Partial<SurfaceConfig> = {}) =>
  surface({ name: 'STAGE', widthM: 25, heightM: 6, pxPerM: 1000 / 6, ...overrides });
/** 3 x 1 WUXGA with 480 px overlaps, 4800 x 1200. */
const cyc = (overrides: Partial<SurfaceConfig> = {}) =>
  surface({ widthM: 18, heightM: 4.5, mode: 'projectors', gridChosen: true, cellM: 0.5, ...overrides });

const scaleNumbers = (s: SurfaceConfig) => {
  const metrics = getSurfaceMetrics(s);
  const { labels, fontSize } = getScaleLayout(s, metrics, measure);
  return { metrics, labels, fontSize };
};

describe('grid axes', () => {
  const rect = { x: 10, y: 20, width: 100, height: 50 };

  it('counts into the surface from a corner, right and up from the center', () => {
    expect(getGridAxes('tl', rect)).toEqual({ x: 10, y: 20, dx: 1, dy: 1 });
    expect(getGridAxes('br', rect)).toEqual({ x: 110, y: 70, dx: -1, dy: -1 });
    expect(getGridAxes('c', rect)).toEqual({ x: 60, y: 45, dx: 1, dy: -1 });
  });
});

describe('meter scale', () => {
  it('counts from the center with negative numbers to the left and below', () => {
    const texts = scaleNumbers(stage()).labels.map((l) => l.text);
    expect(texts).toEqual(expect.arrayContaining(['-11', '0', '11', '2', '-2']));
    // 12.5 m is the edge; a number there would not fit
    expect(texts).not.toContain('-12');
  });

  it('never goes negative from a corner', () => {
    for (const origin of ['tl', 'tr', 'bl', 'br'] as const) {
      expect(scaleNumbers(stage({ origin })).labels.every((l) => !l.text.startsWith('-'))).toBe(true);
    }
  });

  it('skips numbers so that they never overlap, whatever the shape', () => {
    const shapes: Array<Partial<SurfaceConfig>> = [
      {},
      { cellM: 0.05 },
      { widthM: 50, heightM: 1, pxPerM: 200 },
      { widthM: 1, heightM: 20, pxPerM: 200 },
      { widthM: 0.3, heightM: 0.3, pxPerM: 3000, cellM: 0.05 },
      { widthM: 500, heightM: 100, pxPerM: 10, origin: 'br' },
    ];
    for (const shape of shapes) {
      const { labels, fontSize } = scaleNumbers(stage(shape));
      for (const [i, a] of labels.entries()) {
        for (const b of labels.slice(i + 1)) {
          const apartX = Math.abs(a.x - b.x) >= (a.width + b.width) / 2;
          const apartY = Math.abs(a.y - b.y) >= fontSize * 1.2 - 1e-6;
          expect(apartX || apartY, `${JSON.stringify(shape)}: ${a.text} and ${b.text}`).toBe(true);
        }
      }
    }
  });

  it('leaves the numbers out on a side they would fill', () => {
    // 10 x 1000 px: far too narrow for numbers, only the ticks remain there
    const s = stage({ widthM: 0.1, heightM: 10, pxPerM: 100 });
    const { band, labels, fontSize } = getScaleLayout(s, getSurfaceMetrics(s), measure);
    expect(labels).toEqual([]);
    expect(band.x).toBeCloseTo(fontSize * 0.55);
  });

  it('puts ticks on every edge', () => {
    const s = stage();
    const metrics = getSurfaceMetrics(s);
    const { ticks } = getScaleLayout(s, metrics, measure);
    expect(ticks.some((t) => t.x1 === 0)).toBe(true);
    expect(ticks.some((t) => t.y1 === 0)).toBe(true);
    expect(ticks.some((t) => t.y1 === metrics.height)).toBe(true);
    expect(ticks.some((t) => Math.abs(t.x1 - metrics.width) < 1e-6)).toBe(true);
  });
});

describe('meter numbers with many projectors', () => {
  it('are sized by one projector, not by the whole image', () => {
    for (const [across, down, widthM, heightM] of [
      [3, 1, 18, 4.5],
      [2, 2, 12, 7.5],
      [8, 4, 24, 12],
    ] as const) {
      const { fontSize } = scaleNumbers(cyc({ across, down, widthM, heightM }));
      expect(fontSize, `${across}x${down}`).toBeCloseTo(40.8);
    }
  });
});

describe('center of the surface', () => {
  const layout = (overrides: Partial<SurfaceConfig> = {}) => {
    const s = stage({ showColorBars: true, ...overrides });
    return { metrics: getSurfaceMetrics(s), center: getCenterLayout(s, getSurfaceMetrics(s), { x: 40, y: 40 }, measure) };
  };

  it('keeps the middle point free: text above, bars below', () => {
    const { metrics, center } = layout();
    const middle = metrics.height / 2;
    const ring = center.cross!.ring;
    for (const text of [center.name!, ...center.info]) expect(text.y + text.size / 2).toBeLessThan(middle - ring);
    expect(center.bars!.y).toBeGreaterThan(middle + ring);
  });

  it('centers the text when there is neither cross nor bars', () => {
    const { metrics, center } = layout({ showCenterCross: false, showColorBars: false });
    const first = center.name!;
    const last = center.info.at(-1)!;
    const middle = (first.y - first.size * 0.52 + last.y + last.size * 0.65) / 2;
    expect(middle).toBeCloseTo(metrics.height / 2, -1);
    expect(center.cross).toBeNull();
    expect(center.bars).toBeNull();
  });

  it('writes the size in meters and pixels, decimals with a point', () => {
    expect(layout({ widthM: 25.5, pxPerM: 1000 / 6 }).center.info.map((t) => t.text)).toEqual([
      '25.5 x 6 m',
      '4250 x 1000 px',
    ]);
  });

  it('follows the toggles and skips a blank name', () => {
    const { center } = layout({ name: '  ', showSizeInfo: false });
    expect(center.name).toBeNull();
    expect(center.info).toEqual([]);
  });

  it('fits long names and drops text that would be unreadable', () => {
    const long = layout({ name: 'A'.repeat(200) }).center.name!;
    expect(measure('A'.repeat(200), long.size)).toBeLessThanOrEqual(4167);
    expect(fitText(measure, 'ABCDEFGHIJ', 100, 20)).toBe(0);
  });

  it('interrupts the upper arm of the cross where the text is', () => {
    const rect = { x: 0, y: 0, width: 200, height: 100 };
    expect(getCrossLines(rect, 1, null)).toHaveLength(2);
    const lines = getCrossLines(rect, 1, [20, 40]);
    expect(lines.slice(1)).toEqual([
      { x1: 100, y1: 0, x2: 100, y2: 15 },
      { x1: 100, y1: 45, x2: 100, y2: 100 },
    ]);
  });
});

describe('cross color', () => {
  it('is green where red squares would hide it, red otherwise', () => {
    for (const colorTheme of ['red', 'orange', 'magenta'] as const) {
      expect(getCrossColor(surface({ colorTheme }))).toBe('#76ff03');
    }
    expect(getCrossColor(surface({ colorTheme: 'blue' }))).toBe('#ff1744');
    // Per projector colors only count while there are projectors
    expect(getCrossColor(surface({ projectorColors: true }))).toBe('#ff1744');
    expect(getCrossColor(cyc({ projectorColors: true }))).toBe('#76ff03');
    expect(getCrossColor(cyc({ projectorColors: false }))).toBe('#ff1744');
  });
});

describe('projectors', () => {
  it('differ by their colors, circles or diagonals only', () => {
    const differ = (s: SurfaceConfig) => projectorsDiffer(s, getSurfaceMetrics(s));
    expect(differ(cyc())).toBe(true);
    expect(differ(cyc({ projectorColors: false }))).toBe(false);
    expect(differ(cyc({ projectorColors: false, showDiagonals: true }))).toBe(true);
    expect(differ(cyc({ projectorColors: false, showCenterCircle: true }))).toBe(true);
    const plain = { showCheckerboard: false, showVerticalLines: false, showHorizontalLines: false };
    expect(differ(cyc(plain))).toBe(false);
    expect(differ(stage({ showDiagonals: true }))).toBe(false);
  });

  it('list their overlap zones, and every seam once for the whole surface', () => {
    const s = surface({ widthM: 12, heightM: 7.5, mode: 'projectors', across: 2, down: 2 });
    const metrics = getSurfaceMetrics(s);
    expect(getOverlapZones(metrics, metrics.crops[0]!)).toHaveLength(2);
    expect(getSeamZones(metrics)).toEqual([
      { x: metrics.crops[1]!.x, y: 0, width: metrics.overlapX, height: metrics.height },
      { x: 0, y: metrics.crops[2]!.y, width: metrics.width, height: metrics.overlapY },
    ]);
    expect(getSeamZones(getSurfaceMetrics(stage()))).toEqual([]);
  });

  it('get their names outside the seams, in the upper half or, in lower rows, the lower one', () => {
    const s = surface({ widthM: 12, heightM: 7.5, mode: 'projectors', across: 2, down: 2 });
    const metrics = getSurfaceMetrics(s);
    for (const crop of metrics.crops) {
      const label = getProjectorLabels(s, metrics, measure)[crop.index]!;
      expect(label.text).toBe(`PJ ${crop.index + 1}`);
      const seamLeft = metrics.crops[1]!.x;
      const half = measure(label.text, label.size) / 2;
      expect(label.x + half <= seamLeft || label.x - half >= seamLeft + metrics.overlapX).toBe(true);
      expect(label.y < metrics.height / 2).toBe(crop.row === 0);
    }
  });
});

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Every projector name of a surface next to what it must not cover, as the drawing places them. */
function placeAll(s: SurfaceConfig, image?: { width: number; height: number }) {
  const metrics = getSurfaceMetrics(s);
  const scale = s.showMeterScale ? getScaleLayout(s, metrics, measure) : null;
  const band = scale?.band ?? { x: 0, y: 0 };
  const obstacles = getLabelObstacles(metrics, getCenterLayout(s, metrics, band, measure), scale, measure);
  const { center } = obstacles;
  const blocks = [...center, ...obstacles.numbers];
  // A custom logo keeps the corner; the default mark looks for a free cell
  const ownBox = () =>
    image
      ? getProjectionLogoBox(metrics, band, image)
      : getProjectionMarkPlace(s, metrics, measure, getCenterLayout(s, metrics, band, measure), band, {
          ...obstacles,
          inner: getInnerBox(metrics, band),
        }).box;
  const logo = s.showLogo ? ownBox() : null;
  const preferredAll = getProjectorLabels(s, metrics, measure);
  const labels = getProjectorLabels(s, metrics, measure, { ...obstacles, logo, inner: getInnerBox(metrics, band) });
  return metrics.crops.map((crop, i) => {
    const label = labels[i]!;
    return { crop, metrics, center, blocks, logo, preferred: preferredAll[i]!, label, box: getTextBox(label, measure) };
  });
}

describe('projector names', () => {
  const shapes = [
    [10, 4],
    [6, 10],
    [18, 11],
    [25, 6],
    [50, 1],
    [1, 20],
  ] as const;
  const parts = ['showSurfaceName', 'showSizeInfo', 'showColorBars', 'showCenterCross', 'showLogo'] as const;

  it('never cover the center block, the numbers or the logo, on any grid', () => {
    const failures: string[] = [];
    for (let across = 1; across <= 8; across++) {
      for (let down = 1; down <= 4; down++) {
        for (const [widthM, heightM] of shapes) {
          for (let mask = 0; mask < 1 << parts.length; mask++) {
            const toggles = Object.fromEntries(parts.map((key, i) => [key, (mask & (1 << i)) !== 0]));
            const s = cyc({ name: 'CYCLORAMA', across, down, widthM, heightM, ...toggles });
            for (const { blocks, logo, label, box, crop } of placeAll(s)) {
              const where = `${across}x${down} ${widthM}x${heightM} ${mask} PJ ${crop.index + 1}`;
              const inImage =
                box.x >= crop.x && box.y >= crop.y && box.x + box.w <= crop.x + crop.width && box.y + box.h <= crop.y + crop.height;
              if (!label.size) failures.push(`${where}: not drawn`);
              else if (blocks.some((b) => overlaps(box, b))) failures.push(`${where}: covers the surface`);
              else if (logo && overlaps(box, logo)) failures.push(`${where}: covers the logo`);
              else if (!inImage) failures.push(`${where}: outside its image`);
            }
          }
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  const overlapChoices: Array<Partial<SurfaceConfig>> = [
    {},
    { autoOverlap: false, overlap: 0 },
    { autoOverlap: false, overlap: 0.15 },
    { autoOverlap: false, overlap: 0.4 },
    { autoOverlap: false, overlap: 0.5 },
  ];
  const walls = [...shapes, [18, 4.5], [8, 6], [6, 6]] as const;

  /** Every layout with and without the things a name has to avoid. */
  function* allLayouts() {
    for (let across = 1; across <= 8; across++) {
      for (let down = 1; down <= 4; down++) {
        for (const [widthM, heightM] of walls) {
          for (const [o, overlap] of overlapChoices.entries()) {
            for (const full of [false, true]) {
              const toggles = Object.fromEntries(parts.map((key) => [key, full]));
              const s = cyc({ name: 'CYCLORAMA', across, down, widthM, heightM, ...overlap, ...toggles });
              yield { where: `${across}x${down} ${widthM}x${heightM} o${o} ${full ? 'full' : 'bare'}`, placed: placeAll(s) };
            }
          }
        }
      }
    }
  }

  it('never touch each other and stay off the dark end of the ramps', () => {
    const failures: string[] = [];
    for (const { where, placed } of allLayouts()) {
      for (const [i, { box, crop, metrics, label }] of placed.entries()) {
        const name = `${where} PJ ${i + 1}`;
        if (!label.size) failures.push(`${name}: not drawn`);
        // The outer quarter of an overlap is where the projector is nearly dark
        const x = metrics.overlapX / 4;
        const y = metrics.overlapY / 4;
        if (
          (crop.col > 0 && label.x < crop.x + x) ||
          (crop.col < metrics.across - 1 && label.x > crop.x + crop.width - x) ||
          (crop.row > 0 && label.y < crop.y + y) ||
          (crop.row < metrics.down - 1 && label.y > crop.y + crop.height - y)
        ) {
          failures.push(`${name}: too faint`);
        }
        for (const [j, other] of placed.slice(i + 1).entries()) {
          if (overlaps(box, other.box)) failures.push(`${name}: meets PJ ${i + j + 2}`);
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  }, 60_000);

  it('stand on the wall wherever their projector lights it', () => {
    const failures: string[] = [];
    for (const { where, placed } of allLayouts()) {
      for (const [i, { box, crop, metrics, label }] of placed.entries()) {
        const { surface } = metrics;
        // Room for the name between the meter numbers, also in the half of the overlaps
        const width =
          Math.min(crop.x + crop.width - metrics.overlapX / 2, surface.x + surface.width) -
          Math.max(crop.x + metrics.overlapX / 2, surface.x);
        const height =
          Math.min(crop.y + crop.height - metrics.overlapY / 2, surface.y + surface.height) -
          Math.max(crop.y + metrics.overlapY / 2, surface.y);
        if (width < box.w * 2 || height < label.size * 3) continue;
        const off =
          box.x < surface.x - 1 ||
          box.y < surface.y - 1 ||
          box.x + box.w > surface.x + surface.width + 1 ||
          box.y + box.h > surface.y + surface.height + 1;
        if (off) failures.push(`${where} PJ ${i + 1}: in the spill`);
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  }, 60_000);

  it('stand on the wall in the rows that are mostly spill, on one line', () => {
    for (const [widthM, heightM] of [
      [18, 4.5],
      [25, 6],
    ] as const) {
      const placed = placeAll(cyc({ name: 'CYC', across: 2, down: 2, widthM, heightM }));
      for (const { label, box, metrics } of placed) {
        expect(box.y).toBeGreaterThanOrEqual(metrics.surface.y);
        expect(box.y + box.h).toBeLessThanOrEqual(metrics.surface.y + metrics.surface.height);
        expect(label.size).toBeCloseTo(144);
      }
      expect(placed[0]!.label.y).toBeCloseTo(placed[1]!.label.y);
      expect(placed[2]!.label.y).toBeCloseTo(placed[3]!.label.y);
    }
  });

  it('stay where they are when they cover nothing', () => {
    for (const { label, preferred } of placeAll(cyc({ name: 'CYC' }))) {
      if (label.text !== 'PJ 2') expect(label).toEqual(preferred);
    }
  });

  it('become a smaller tag in the top left of the part only that projector shows', () => {
    const middle = placeAll(cyc({ name: 'MIDDLE', across: 1, down: 3, widthM: 6, heightM: 10 }))[1]!;
    const { label, preferred, blocks, box, crop, metrics } = middle;
    expect(blocks.some((b) => overlaps(getTextBox(preferred, measure), b))).toBe(true);
    expect(label.size).toBeCloseTo(preferred.size * 0.6);
    expect(box.y).toBeGreaterThanOrEqual(crop.y + metrics.overlapY);
    expect(box.y + box.h).toBeLessThanOrEqual(crop.y + crop.height - metrics.overlapY);
    expect(box.x + box.w).toBeLessThan(metrics.width / 2);
    expect(box.y + box.h).toBeLessThan(crop.y + crop.height / 2);
  });

  it('become a tag, never a full size name elsewhere, when the center block is in the way', () => {
    for (const [across, down, widthM] of [
      [3, 3, 16],
      [5, 3, 28],
    ] as const) {
      const s = cyc({ name: 'MIDDLE OF THE WALL', across, down, widthM, heightM: 10, showColorBars: true });
      for (const { label, preferred, center } of placeAll(s)) {
        if (!center.some((b) => overlaps(getTextBox(preferred, measure), b))) continue;
        expect(label.size).toBeLessThanOrEqual(preferred.size * 0.6 + 1e-9);
      }
    }
  });

  it('keep their size and stay on one line when only the meter numbers are in the way', () => {
    const [first, second] = placeAll(cyc({ name: 'CYC', across: 2 }));
    for (const { label, preferred, blocks } of [first!, second!]) {
      expect(blocks.some((b) => overlaps(getTextBox(preferred, measure), b))).toBe(true);
      expect(label.size).toBe(preferred.size);
      expect(label.x).toBe(preferred.x);
    }
    expect(first!.label.y).toBeCloseTo(second!.label.y);
  });

  it('keep their size when only the logo is in the way', () => {
    for (const [across, down] of [
      [3, 3],
      [5, 3],
    ] as const) {
      const s = cyc({ name: 'CYC', across, down, widthM: across * 6, heightM: 10, showLogo: true });
      // A wide custom logo, which keeps the corner that the name of the last projector wants
      const { label, preferred, logo, box } = placeAll(s, { width: 380, height: 100 }).at(-1)!;
      expect(overlaps(getTextBox(preferred, measure), logo!)).toBe(true);
      expect(label.size).toBe(preferred.size);
      expect(overlaps(box, logo!)).toBe(false);
    }
  });

  it('keep well away from the center block on a 3 x 3 grid', () => {
    // A name as wide as the middle projector leaves no free corner; this one does
    const s = cyc({ name: 'BIG', across: 3, down: 3, widthM: 16, heightM: 10, showColorBars: true });
    const { label, box, metrics } = placeAll(s)[4]!;
    const band = getScaleLayout(s, metrics, measure).band;
    const center = getCenterLayout(s, metrics, band, measure);
    const texts = [center.name!, ...center.info].map((t) => getTextBox(t, measure));
    for (const b of [...texts, center.bars!]) {
      // The free space between the two boxes, along the axis where it is largest
      const gap = Math.max(b.x - (box.x + box.w), box.x - (b.x + b.w), b.y - (box.y + box.h), box.y - (b.y + b.h));
      expect(gap).toBeGreaterThanOrEqual(label.size);
    }
  });
});

describe('logo box', () => {
  it('sits in the bottom-right corner of the surface, inside the scale', () => {
    const metrics = getSurfaceMetrics(cyc({ autoOverlap: false, overlap: 0.15 }));
    const band = { x: 50, y: 40 };
    for (const image of [{ width: 300, height: 100 }, { width: 100, height: 100 }]) {
      const box = getProjectionLogoBox(metrics, band, image);
      expect(box.x + box.w).toBeLessThanOrEqual(metrics.surface.x + metrics.surface.width - band.x);
      expect(box.y + box.h).toBeLessThanOrEqual(metrics.surface.y + metrics.surface.height - band.y);
    }
    const square = getProjectionLogoBox(metrics, band, { width: 100, height: 100 });
    expect(square.w).toBeCloseTo(square.h);
  });
});

describe('default mark place', () => {
  const place = (s: SurfaceConfig) => {
    const metrics = getSurfaceMetrics(s);
    const scale = s.showMeterScale ? getScaleLayout(s, metrics, measure) : null;
    const band = scale?.band ?? { x: 0, y: 0 };
    const center = getCenterLayout(s, metrics, band, measure);
    const obstacles = { ...getLabelObstacles(metrics, center, scale, measure), inner: getInnerBox(metrics, band) };
    const mark = getProjectionMarkPlace(s, metrics, measure, center, band, obstacles);
    const names = getProjectorLabels(s, metrics, measure, { ...obstacles, logo: mark.box })
      .filter((label) => label.size)
      .map((label) => getTextBox(label, measure));
    return { metrics, obstacles, names, ...mark };
  };
  /** Column and row of the grid cell around the middle of the box. */
  const cellOf = (s: SurfaceConfig, box: Box) => {
    const metrics = getSurfaceMetrics(s);
    const axes = getGridAxes(s.origin, metrics.surface);
    const cell = s.cellM / metrics.mPerPx;
    return [Math.floor((box.x + box.w / 2 - axes.x) / cell), Math.floor((box.y + box.h / 2 - axes.y) / cell)] as const;
  };
  const wall = (overrides: Partial<SurfaceConfig> = {}) =>
    surface({ widthM: 10, heightM: 4, pxPerM: 270, cellM: 1, gridChosen: true, showLogo: true, ...overrides });

  it('stands in a dark cell near the bottom right, clear of the numbers', () => {
    const s = wall();
    const { box, contour, metrics, obstacles, names } = place(s);
    expect(contour).toBe(0);
    expect(box.h).toBeCloseTo(0.12 * 1080);
    const [col, row] = cellOf(s, box);
    expect(Math.abs(col + row) % 2).toBe(1);
    expect(box.x + box.w / 2).toBeGreaterThan(metrics.width * 0.75);
    expect(box.y + box.h / 2).toBeGreaterThan(metrics.height * 0.75);
    expect(box.x + box.w).toBeLessThanOrEqual(obstacles.inner.x + obstacles.inner.w);
    expect(box.y + box.h).toBeLessThanOrEqual(obstacles.inner.y + obstacles.inner.h);
    for (const b of [...obstacles.center, ...obstacles.numbers, ...names]) expect(overlaps(box, b)).toBe(false);
  });

  it('stays out of the overlaps of several projectors', () => {
    const s = cyc({ showLogo: true, cellM: 1 });
    const { box, contour, metrics, names } = place(s);
    expect(contour).toBe(0);
    for (const z of getSeamZones(metrics)) expect(overlaps(box, { x: z.x, y: z.y, w: z.width, h: z.height })).toBe(false);
    for (const b of names) expect(overlaps(box, b)).toBe(false);
  });

  it('takes the corner with a contour when the cells are too small for it', () => {
    const { box, contour, obstacles } = place(wall({ cellM: 0.25 }));
    expect(contour).toBeGreaterThan(0);
    expect(box.x + box.w).toBeGreaterThan(obstacles.inner.x + obstacles.inner.w - 0.05 * 1080);
  });

  it('never covers the center block or the numbers in a dark cell, on any surface', () => {
    for (const [widthM, heightM] of [[10, 4], [6, 10], [25, 6], [50, 2], [3, 3]] as const) {
      for (const cellM of [0.25, 0.5, 1, 2]) {
        for (const origin of ['c', 'tl', 'br'] as const) {
          const { box, contour, obstacles } = place(wall({ widthM, heightM, cellM, origin }));
          if (contour) continue;
          for (const b of [...obstacles.center, ...obstacles.numbers]) expect(overlaps(box, b)).toBe(false);
        }
      }
    }
  });
});

/** The value of a gradient at `at`, from its stops. */
function sample(stops: Array<[number, number]>, at: number): number {
  const sorted = [...stops].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i++) {
    const [from, a] = sorted[i - 1]!;
    const [to, b] = sorted[i]!;
    if (at >= from && at <= to) return to === from ? b : a + ((b - a) * (at - from)) / (to - from);
  }
  return sorted.at(-1)?.[1] ?? 1;
}

describe('blend ramps', () => {
  const share = 0.25;
  const curves = ['linear', 'smooth', 'steep'] as const;

  it('add up to 1 across a seam, in light', () => {
    for (const curve of curves) {
      const level = (t: number) => blendRamp(curve, t);
      const left = getRampStops(share, false, true, level);
      const right = getRampStops(share, true, false, level);
      for (let i = 0; i <= 100; i++) {
        const at = (share * i) / 100;
        expect(sample(left, 1 - share + at) + sample(right, at)).toBeCloseTo(1, 6);
      }
    }
  });

  it('add up to 1 across a seam also from the gamma corrected pixel values', () => {
    const gamma = 2.2;
    for (const curve of curves) {
      const level = (t: number) => blendRamp(curve, t) ** (1 / gamma);
      const left = getRampStops(share, false, true, level);
      const right = getRampStops(share, true, false, level);
      for (let i = 0; i <= 100; i++) {
        const at = (share * i) / 100;
        // Rounding can leave the interpolation a hair below 0, which has no power
        const value = (stops: Array<[number, number]>, x: number) => Math.max(0, sample(stops, x));
        const light = value(left, 1 - share + at) ** gamma + value(right, at) ** gamma;
        expect(Math.abs(light - 1)).toBeLessThan(0.02);
      }
    }
  });

  it('leave edges without a neighbor and the middle untouched', () => {
    const stops = getRampStops(share, false, true, (t) => t);
    expect(sample(stops, 0)).toBe(1);
    expect(sample(stops, 0.5)).toBe(1);
    expect(sample(stops, 1)).toBe(0);
  });
});
