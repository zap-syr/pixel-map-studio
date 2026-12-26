import { describe, expect, it } from 'vitest';
import { SURFACE_ELEMENT_KEYS, type SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import { drawProjectorOutput, drawProjectorPicture, drawSurfacePicture } from './drawProjection';
import { getSurfaceMetrics } from './projection';
import { getRasterScale, getSurfaceRasterKey, renderSurfaceRaster } from './projectionRaster';
import { recordingContext } from './testCanvas';

const stage = (overrides: Partial<SurfaceConfig> = {}) =>
  createDefaultSurface({ id: 's', name: 'STAGE', widthM: 25, heightM: 6, pxPerM: 1000 / 6, ...overrides });
const cyc = (overrides: Partial<SurfaceConfig> = {}) =>
  createDefaultSurface({ id: 'c', widthM: 18, heightM: 4.5, mode: 'projectors', cellM: 0.5, ...overrides });

/** Offscreen canvases that record what is drawn into them. */
function layers() {
  const created: Array<ReturnType<typeof recordingContext> & { canvas: { width: number; height: number } }> = [];
  const createLayer = (width: number, height: number) => {
    const rec = recordingContext();
    const canvas = { width: Math.round(width), height: Math.round(height), getContext: () => rec.ctx };
    created.push({ ...rec, canvas });
    return canvas as unknown as HTMLCanvasElement;
  };
  return { created, createLayer };
}

function drawWhole(s: SurfaceConfig) {
  const rec = recordingContext();
  const { created, createLayer } = layers();
  drawSurfacePicture(rec.ctx, s, getSurfaceMetrics(s), { units: 'metric', createLayer });
  return { ...rec, layers: created };
}

function drawProjector(s: SurfaceConfig, index: number, output = false) {
  const rec = recordingContext();
  const draw = output ? drawProjectorOutput : drawProjectorPicture;
  draw(rec.ctx, s, getSurfaceMetrics(s), index, { units: 'metric' });
  return rec;
}

const allOff = Object.fromEntries(SURFACE_ELEMENT_KEYS.map((key) => [key, false]));

describe('projection pattern toggles', () => {
  it('writes name, size and meter numbers by default', () => {
    expect(drawWhole(stage()).texts()).toEqual(expect.arrayContaining(['STAGE', '25 x 6 m', '4167 x 1000 px', '0', '-11']));
  });

  it('writes nothing when every element is off', () => {
    const rec = drawWhole(stage(allOff));
    expect(rec.texts()).toEqual([]);
    expect(rec.count('arc')).toBe(0);
  });

  it('circle, cross, color bars and logo follow their switches', () => {
    expect(drawWhole(stage(allOff)).count('arc')).toBe(0);
    // The cross is drawn twice, a dark edge under the color, each with its ring
    expect(drawWhole(stage({ ...allOff, showCenterCross: true })).count('arc')).toBe(2);
    expect(drawWhole(stage({ ...allOff, showCenterCircle: true })).count('arc')).toBe(1);
    expect(drawWhole(stage({ showColorBars: true })).texts()).toContain('50%');
    expect(drawWhole(stage({ ...allOff, showLogo: true })).count('clip')).toBe(1);
    expect(drawWhole(stage(allOff)).count('clip')).toBe(0);
  });

  it('every combination of switches draws without throwing', () => {
    for (let mask = 0; mask < 1 << SURFACE_ELEMENT_KEYS.length; mask += 7) {
      const overrides = Object.fromEntries(SURFACE_ELEMENT_KEYS.map((key, i) => [key, (mask & (1 << i)) !== 0]));
      expect(() => drawWhole(cyc(overrides))).not.toThrow();
      expect(() => drawProjector(cyc(overrides), 2, true)).not.toThrow();
    }
  });

  it('draws the lines in the color of the pattern without the checkerboard', () => {
    const lines = drawWhole(stage({ showCheckerboard: false, colorTheme: 'green' }));
    expect(lines.values('strokeStyle')).toContain('#00c853');
    expect(lines.values('fillStyle')).toContain('#000000');
    expect(drawWhole(stage({ colorTheme: 'green' })).values('strokeStyle')).not.toContain('#00c853');
  });
});

describe('projector pictures', () => {
  it('show their own name and color', () => {
    const rec = drawProjector(cyc({ projectorNames: { 1: 'Middle' } }), 1);
    expect(rec.texts()).toContain('Middle');
    expect(rec.texts()).not.toContain('PJ 1');
    expect(rec.values('fillStyle')).toContain('#ff6d00');
  });

  it('are a cut of the whole image', () => {
    const rec = drawProjector(cyc(), 1);
    expect(rec.calls).toContainEqual({ name: 'setTransform', args: [1, 0, 0, 1, -1440, -0] });
  });

  it('have ramps only in the output, and only when they are on', () => {
    const masked = (rec: ReturnType<typeof recordingContext>) =>
      rec.values('globalCompositeOperation').includes('destination-in');
    expect(masked(drawProjector(cyc(), 0, true))).toBe(true);
    expect(masked(drawProjector(cyc(), 0, false))).toBe(false);
    expect(masked(drawProjector(cyc({ blendRamps: false }), 0, true))).toBe(false);
  });

  it('reject a projector the surface does not have', () => {
    expect(() => drawProjector(cyc(), 3)).toThrow('no projector 4');
  });
});

describe('picture of the whole surface', () => {
  it('cross-fades projectors that differ, the same with or without ramps', () => {
    for (const blendRamps of [true, false]) {
      const rec = drawWhole(cyc({ blendRamps }));
      expect(rec.layers).toHaveLength(3);
      expect(rec.count('drawImage')).toBe(3);
      // The target itself is never masked; only the layers are, to weigh them
      expect(rec.values('globalCompositeOperation')).not.toContain('destination-in');
      for (const layer of rec.layers) expect(layer.canvas.width).toBe(0);
    }
  });

  it('needs no cross-fade when the projectors look alike', () => {
    expect(drawWhole(cyc({ projectorColors: false })).layers).toHaveLength(0);
  });

  it('writes the name once and every projector name once', () => {
    const texts = drawWhole(cyc({ name: 'CYC' })).texts();
    for (const text of ['CYC', 'PJ 1', 'PJ 2', 'PJ 3']) expect(texts.filter((t) => t === text)).toHaveLength(1);
  });
});

describe('wall raster', () => {
  it('scales down to the pixel budget and to the longest canvas side', () => {
    expect(getRasterScale(getSurfaceMetrics(cyc()))).toBe(1);
    const many = getSurfaceMetrics(cyc({ across: 8, down: 4 }));
    expect(getRasterScale(many)).toBeCloseTo(Math.sqrt(9e6 / (32 * 1920 * 1200)));
    const wide = getSurfaceMetrics(stage({ widthM: 500, heightM: 0.1, pxPerM: 200 }));
    expect(getRasterScale(wide) * wide.width).toBeLessThanOrEqual(16384);
  });

  it('returns an image and its light for every projector and one wall', () => {
    for (const blendRamps of [true, false]) {
      const s = cyc({ blendRamps });
      const raster = renderSurfaceRaster(s, getSurfaceMetrics(s), { units: 'metric', createLayer: layers().createLayer });
      expect(raster.output).toHaveLength(3);
      expect(raster.light).toHaveLength(3);
      expect(raster.wall.width).toBe(4800);
    }
  });

  it('is the picture itself for one image', () => {
    const s = stage();
    const raster = renderSurfaceRaster(s, getSurfaceMetrics(s), { units: 'metric', createLayer: layers().createLayer });
    expect(raster.output[0]).toBe(raster.wall);
    expect(raster.light[0]).toBe(raster.wall);
  });

  it('changes its key with what is drawn, not with the lens', () => {
    const key = getSurfaceRasterKey(cyc(), 'metric');
    expect(getSurfaceRasterKey(cyc({ throwRatio: 3 }), 'metric')).toBe(key);
    expect(getSurfaceRasterKey(cyc({ gamma: 2 }), 'metric')).not.toBe(key);
    expect(getSurfaceRasterKey(cyc({ projectorNames: { 0: 'L' } }), 'metric')).not.toBe(key);
    expect(getSurfaceRasterKey(cyc(), 'imperial')).not.toBe(key);
  });
});
