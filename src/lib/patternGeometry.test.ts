import { describe, expect, it } from 'vitest';
import { getTotalResolution } from './calc';
import { createDefaultPattern } from './defaults';
import {
  fitFontSize,
  fitImageBox,
  getBorderWidth,
  getCalibrationLineWidth,
  getCenterStack,
  getColorBarsLayout,
  getCornerCircles,
  getDefaultLogoHeight,
  getLogoBox,
} from './patternGeometry';

function circles(overrides: Parameters<typeof createDefaultPattern>[0]) {
  const p = createDefaultPattern(overrides);
  const { width, height } = getTotalResolution(p);
  return { ...getCornerCircles(p, width, height), width, height, lineWidth: getCalibrationLineWidth(width, height), p };
}

describe('getCornerCircles', () => {
  it('fills 2x2 panels of 500 x 500 mm (a 1000 x 1000 mm square)', () => {
    const c = circles({ cols: 10, rows: 6, panelResX: 192, panelResY: 192 });
    const diameter = c.radius * 2 + c.lineWidth;
    expect(diameter).toBeCloseTo(2 * 192);
  });

  it('fills 2x1 panels of 500 x 1000 mm', () => {
    const c = circles({ cols: 10, rows: 6, panelResX: 168, panelResY: 336, physicalWidthMm: 500, physicalHeightMm: 1000 });
    expect(c.radius * 2 + c.lineWidth).toBeCloseTo(2 * 168);
  });

  it('fills 1x2 panels of 1000 x 500 mm', () => {
    const c = circles({ cols: 10, rows: 6, panelResX: 336, panelResY: 168, physicalWidthMm: 1000, physicalHeightMm: 500 });
    expect(c.radius * 2 + c.lineWidth).toBeCloseTo(2 * 168);
  });

  it('touches the screen corners', () => {
    const c = circles({ cols: 10, rows: 6 });
    const [first, second, third, fourth] = c.centers;
    expect(first).toEqual([c.radius + c.lineWidth / 2, c.radius + c.lineWidth / 2]);
    expect(second?.[0]).toBeCloseTo(c.width - c.radius - c.lineWidth / 2);
    expect(third?.[1]).toBeCloseTo(c.height - c.radius - c.lineWidth / 2);
    expect(fourth).toBeDefined();
  });

  it('is clamped to the grid and to half of the screen', () => {
    // A single 500 x 500 mm panel: the 2x2 span shrinks to the one panel, then to half of the screen
    const c = circles({ cols: 1, rows: 1, panelResX: 200, panelResY: 200 });
    expect(c.radius * 2 + c.lineWidth).toBeCloseTo(100);
    // Overlapping circles at the same center are drawn once
    expect(c.centers.length).toBeLessThanOrEqual(4);
  });

  it('scales to custom panel sizes using the larger side as the target', () => {
    // 1200 x 600 mm panels: target 1200 mm, one panel wide and two high
    const c = circles({ cols: 10, rows: 6, panelResX: 400, panelResY: 200, physicalWidthMm: 1200, physicalHeightMm: 600 });
    expect(c.radius * 2 + c.lineWidth).toBeCloseTo(400);
  });
});

describe('fitFontSize', () => {
  it('keeps the size when the text fits and shrinks it proportionally otherwise', () => {
    expect(fitFontSize(40, 100, 200, 10)).toBe(40);
    expect(fitFontSize(40, 400, 200, 10)).toBe(20);
    expect(fitFontSize(40, 4000, 200, 10)).toBe(10);
  });
});

describe('getCenterStack', () => {
  it('centers the name alone and the bars alone', () => {
    const nameOnly = getCenterStack(1920, 1080, true, false, 100);
    expect(nameOnly.nameY).toBe(540);
    expect(nameOnly.bars).toBeNull();

    const barsOnly = getCenterStack(1920, 1080, false, true, 0);
    expect(barsOnly.bars).not.toBeNull();
    const bars = barsOnly.bars;
    if (bars) expect(bars.y + bars.h / 2).toBeCloseTo(540);
  });

  it('stacks the name above the bars without overlap, inside the screen', () => {
    const s = getCenterStack(1920, 1080, true, true, 140);
    expect(s.bars).not.toBeNull();
    const bars = s.bars;
    if (!bars) return;
    expect(s.nameY + s.nameFontSize * 0.45).toBeLessThanOrEqual(bars.y);
    expect(bars.y + bars.h).toBeLessThan(1080);
    expect(s.nameY - s.nameFontSize * 0.45).toBeGreaterThan(0);
    // The block is vertically centered
    const top = s.nameY - s.nameFontSize * 0.45;
    expect(top + (bars.y + bars.h)).toBeCloseTo(1080);
  });

  it('shrinks a stack that would not fit on a small screen', () => {
    const s = getCenterStack(300, 120, true, true, 100);
    expect(s.nameFontSize).toBeLessThan(100);
    const bars = s.bars;
    if (bars) expect(bars.y + bars.h).toBeLessThan(120);
  });

  it('draws nothing when both are off', () => {
    expect(getCenterStack(1920, 1080, false, false, 0).bars).toBeNull();
  });
});

describe('getColorBarsLayout', () => {
  it('splits the block into three tiers that fill its height', () => {
    const box = { x: 100, y: 200, w: 1000, h: 280 };
    const layout = getColorBarsLayout(box);
    expect(layout).not.toBeNull();
    if (!layout) return;
    expect(layout.swatches.y).toBe(200);
    expect(layout.gray.y).toBe(layout.swatches.y + layout.swatches.h);
    expect(layout.ramp.y).toBe(layout.gray.y + layout.gray.h);
    expect(layout.ramp.y + layout.ramp.h).toBe(480);
    expect(layout.swatches.h / box.h).toBeCloseTo(0.46, 1);
    expect(layout.gray.h / box.h).toBeCloseTo(0.27, 1);
    expect(layout.midX).toBe(600);
    expect(layout.whiteX).toBe(850);
  });

  it('shows the labels only when there is room', () => {
    const big = getColorBarsLayout({ x: 0, y: 0, w: 1000, h: 280 });
    const small = getColorBarsLayout({ x: 0, y: 0, w: 100, h: 30 });
    expect(big).toMatchObject({ showSwatchTags: true, showGrayTags: true, showPatchTags: true });
    expect(small).toMatchObject({ showSwatchTags: false, showGrayTags: false, showPatchTags: false });
  });

  it('refuses a degenerate box', () => {
    expect(getColorBarsLayout({ x: 0, y: 0, w: 10, h: 100 })).toBeNull();
    expect(getColorBarsLayout({ x: 0, y: 0, w: 100, h: 6 })).toBeNull();
  });
});

describe('getLogoBox', () => {
  const image = { width: 300, height: 100 };

  it('sits in the bottom-right corner, inside the border', () => {
    const box = getLogoBox(3840, 1920, image);
    expect(box.x + box.w).toBeLessThan(3840 - getBorderWidth(3840, 1920));
    expect(box.y + box.h).toBeLessThan(1920 - getBorderWidth(3840, 1920));
    // Same margin on the right and at the bottom
    expect(3840 - (box.x + box.w)).toBeCloseTo(1920 - (box.y + box.h));
  });

  it('stays small and clear of the bottom-left resolution stamp', () => {
    const box = getLogoBox(3840, 1920, image);
    expect(box.w).toBeLessThanOrEqual(3840 * 0.24);
    expect(box.h).toBeLessThanOrEqual(1920 * 0.13 + 1e-9);
    expect(box.x).toBeGreaterThan(3840 / 2);
  });

  it('fits a custom image into the same maximum box, keeping its aspect ratio', () => {
    const wide = getLogoBox(3840, 1920, { width: 1000, height: 100 });
    expect(wide.w / wide.h).toBeCloseTo(10);
    const tall = getLogoBox(3840, 1920, { width: 100, height: 1000 });
    expect(tall.w / tall.h).toBeCloseTo(0.1);
    expect(tall.h).toBeLessThanOrEqual(1920 * 0.13);
  });

  it('limits the height of the default logo by the box, with a floor', () => {
    expect(getDefaultLogoHeight(2000, 250)).toBe(250);
    expect(getDefaultLogoHeight(500, 250)).toBeCloseTo(170);
    expect(getDefaultLogoHeight(20, 10)).toBe(18);
    expect(fitImageBox(200, 100, 100, 100)).toEqual({ w: 100, h: 50 });
  });
});
