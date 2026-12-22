import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';
import { getPatternLogoKey } from './logoImage';

/** Long side of a preview texture; larger screens are downscaled for performance. */
const MAX_TEXTURE_SIDE = 2048;
const CACHE_LIMIT = 48;

const cache = new Map<string, HTMLCanvasElement>();

/**
 * Cache key: only fields that affect the drawing. The physical size matters too (it sizes the corner
 * circles), and the logo part changes once a custom image is decoded, so the texture is redrawn then.
 */
export function textureKey(p: PatternConfig): string {
  return JSON.stringify([
    p.screenName,
    p.cols,
    p.rows,
    p.panelResX,
    p.panelResY,
    p.physicalWidthMm,
    p.physicalHeightMm,
    p.colorTheme,
    p.removedPanels,
    p.showDiagonals,
    p.showCornerCircles,
    p.showCenterCircle,
    p.showPanelNumbers,
    p.showScreenName,
    p.showColorBars,
    getPatternLogoKey(p),
  ]);
}

/**
 * Returns a (possibly downscaled) rendering of the pattern for on-screen use.
 * Results are cached; null if the pattern cannot be rendered (invalid size).
 */
export function getPatternTexture(p: PatternConfig): HTMLCanvasElement | null {
  const { width, height } = getTotalResolution(p);
  if (getCanvasLimitError(width, height)) return null;

  const key = textureKey(p);
  const cached = cache.get(key);
  if (cached) {
    // Refresh the entry so the least recently used one is evicted first
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }

  const scale = Math.min(1, MAX_TEXTURE_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(canvas.width / width, canvas.height / height);
  drawPattern(ctx, p);

  cache.set(key, canvas);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return canvas;
}
