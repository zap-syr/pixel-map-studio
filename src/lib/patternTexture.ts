import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';
import { getPatternLogoKey } from './logoImage';

/** Long side of a preview texture; larger screens are downscaled for performance. */
const MAX_TEXTURE_SIDE = 2048;
/** How many textures beyond the current ones are kept, for an undo or a copy of a screen. */
const CACHE_LIMIT = 48;

/**
 * Keeps the texture every screen has now, however many screens are drawn: a cache of a fixed size would draw all
 * of them again at every change once they outnumber it. Textures of earlier states are kept up to `limit`.
 */
export function createTextureCache<T>(draw: (p: PatternConfig) => T | null, limit: number) {
  const current = new Map<string, { key: string; texture: T }>();
  /** By key, the least recently used first. */
  const recent = new Map<string, T>();
  const remember = (key: string, texture: T) => {
    recent.delete(key);
    recent.set(key, texture);
    while (recent.size > limit) recent.delete(recent.keys().next().value!);
  };

  return {
    get(p: PatternConfig): T | null {
      const key = textureKey(p);
      const own = current.get(p.id);
      if (own?.key === key) return own.texture;
      const texture = recent.get(key) ?? draw(p);
      if (texture === null) return null;
      if (own) remember(own.key, own.texture);
      remember(key, texture);
      current.set(p.id, { key, texture });
      return texture;
    },
    /** Lets go of the screens that are not among `patterns`, so that nothing grows with removed screens. */
    keep(patterns: readonly PatternConfig[]): void {
      const ids = new Set(patterns.map((p) => p.id));
      for (const [id, { key, texture }] of current) {
        if (ids.has(id)) continue;
        current.delete(id);
        remember(key, texture);
      }
    },
  };
}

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

/** A (possibly downscaled) rendering of the pattern; null if it cannot be rendered (invalid size). */
function drawTexture(p: PatternConfig): HTMLCanvasElement | null {
  const { width, height } = getTotalResolution(p);
  if (getCanvasLimitError(width, height)) return null;

  const scale = Math.min(1, MAX_TEXTURE_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(canvas.width / width, canvas.height / height);
  drawPattern(ctx, p);
  return canvas;
}

const textures = createTextureCache(drawTexture, CACHE_LIMIT);
/** The rendering of a screen for on-screen use, cached. */
export const getPatternTexture = textures.get;
/** To call with the screens of the project when they change. */
export const keepPatternTextures = textures.keep;
