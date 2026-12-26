/** On-screen picture of a surface on its wall, where the light of the projectors adds up. */
import type { SurfaceConfig } from '../types/surface';
import { MAX_CANVAS_SIDE } from './calc';
import {
  applyRamps,
  createLayerCanvas,
  drawProjectorPicture,
  fillBehind,
  getContext,
  rampValue,
  releaseCanvas,
  setImageTransform,
  type DrawProjectionOptions,
} from './drawProjection';
import { getPatternLogoKey } from './logoImage';
import { blendRamp, getSurfaceMetrics, type ProjectorCrop, type SurfaceMetrics } from './projection';
import type { Units } from './units';

/** Pixels of all projector images of one surface together. */
const PIXEL_BUDGET = 9_000_000;
/** Twice the light is 2^(1/2.2) = 1.37 times the level: what two overlapping projectors add without ramps. */
const DOUBLE = 0.37;

export interface SurfaceRaster {
  /** Size of the canvases relative to the native resolution. */
  scale: number;
  /** The image of every projector, as in its PNG. */
  output: HTMLCanvasElement[];
  /** Its share of the light on the wall: adding these up gives about the wall. */
  light: HTMLCanvasElement[];
  wall: HTMLCanvasElement;
}

/** Downscale that keeps all images within the pixel budget and the wall within the longest canvas side. */
export function getRasterScale(metrics: SurfaceMetrics): number {
  const output = metrics.crops[0] ?? metrics;
  return Math.min(
    1,
    Math.sqrt(PIXEL_BUDGET / (metrics.count * output.width * output.height)),
    MAX_CANVAS_SIDE / Math.max(metrics.width, metrics.height),
  );
}

export function renderSurfaceRaster(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  { units, logoImage, createLayer = createLayerCanvas }: Omit<DrawProjectionOptions, 'scale'>,
): SurfaceRaster {
  const scale = getRasterScale(metrics);
  const picture = (crop: ProjectorCrop) => {
    const canvas = createLayer(crop.width * scale, crop.height * scale);
    drawProjectorPicture(getContext(canvas), s, metrics, crop.index, { units, scale, logoImage });
    return canvas;
  };

  const first = metrics.crops[0];
  if (metrics.count === 1 && first) {
    const only = picture(first);
    return { scale, output: [only], light: [only], wall: only };
  }

  /** A copy of a picture multiplied with ramps; transparent where they take light away. */
  const ramped = (source: HTMLCanvasElement, crop: ProjectorCrop, level: (t: number) => number) => {
    const canvas = createLayer(source.width, source.height);
    const ctx = getContext(canvas);
    ctx.drawImage(source, 0, 0);
    setImageTransform(ctx, scale, crop);
    applyRamps(ctx, metrics, crop, level);
    return canvas;
  };

  const wall = createLayer(metrics.width * scale, metrics.height * scale);
  const wg = getContext(wall);
  wg.fillStyle = '#000000';
  wg.fillRect(0, 0, wall.width, wall.height);
  const output: HTMLCanvasElement[] = [];
  const light: HTMLCanvasElement[] = [];

  for (const crop of metrics.crops) {
    const plain = picture(crop);
    const x = crop.x * scale;
    const y = crop.y * scale;
    if (s.blendRamps) {
      const out = ramped(plain, crop, rampValue(s));
      const octx = getContext(out);
      setImageTransform(octx, scale, crop);
      fillBehind(octx, crop);
      output.push(out);
      const share = ramped(plain, crop, (t) => blendRamp(s.blendCurve, t));
      light.push(share);
      wg.globalCompositeOperation = 'lighter';
      wg.drawImage(share, x, y);
      releaseCanvas(plain);
    } else {
      output.push(plain);
      light.push(ramped(plain, crop, (t) => (t < 1 ? (1 + DOUBLE) / 2 : 1)));
      // Brighter of both + 0.37 x darker of both: exact for equal pictures and for a black one
      const darker = createLayer(plain.width, plain.height);
      const dg = getContext(darker);
      dg.drawImage(wall, -x, -y);
      dg.globalCompositeOperation = 'darken';
      dg.drawImage(plain, 0, 0);
      wg.globalCompositeOperation = 'lighten';
      wg.drawImage(plain, x, y);
      wg.globalCompositeOperation = 'lighter';
      wg.globalAlpha = DOUBLE;
      wg.drawImage(darker, x, y);
      wg.globalAlpha = 1;
      releaseCanvas(darker);
    }
  }
  wg.globalCompositeOperation = 'source-over';
  return { scale, output, light, wall };
}

/** Changes with everything that changes the picture, including the loading state of a custom logo. */
export function getSurfaceRasterKey(s: SurfaceConfig, units: Units): string {
  // Everything but the settings that only matter for the lens, so a new field is never forgotten
  return JSON.stringify({ ...s, customLogoUrl: getPatternLogoKey(s), throwRatio: 0, gridChosen: false, units });
}

let cached: { key: string; raster: SurfaceRaster } | null = null;

/** The raster of the surface; the last one is kept, so repainting while panning costs nothing. */
export function getSurfaceRaster(s: SurfaceConfig, units: Units): SurfaceRaster {
  const key = getSurfaceRasterKey(s, units);
  if (cached?.key !== key) {
    // Freed before the next one is drawn: canvas memory is limited and the collector is slow to give it back
    releaseSurfaceRaster();
    cached = { key, raster: renderSurfaceRaster(s, getSurfaceMetrics(s), { units }) };
  }
  return cached.raster;
}

export function releaseSurfaceRaster(): void {
  if (!cached) return;
  const { wall, output, light } = cached.raster;
  for (const canvas of new Set([wall, ...output, ...light])) releaseCanvas(canvas);
  cached = null;
}
