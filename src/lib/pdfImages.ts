/** Cache keys and bounded cache of the images placed into the PDF (pure, no DOM). */

import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { getItemRects } from './canvasCalc';
import { textureKey } from './patternTexture';
import { getSurfaceRasterKey } from './projectionRaster';

/** `opaque` images are flattened on white, see `isScreenImageOpaque`. */
export function screenImageKey(p: PatternConfig, maxSide: number, opaque: boolean): string {
  return JSON.stringify(['screen', maxSide, opaque, textureKey(p)]);
}

/** A canvas image also depends on which screens it holds, where, and in which stacking order. */
export function canvasImageKey(canvas: CanvasProject, patterns: readonly PatternConfig[], maxSide: number): string {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  const items = getItemRects(canvas.items, patterns).map(({ item, rect }) => {
    const p = byId.get(item.patternId);
    return [rect.x, rect.y, p ? textureKey(p) : ''];
  });
  return JSON.stringify(['canvas', maxSide, items]);
}

/**
 * The raster key of the stage in the app already holds everything that changes the picture of a surface (and
 * a little more, which only costs a redraw).
 */
export function surfaceImageKey(s: SurfaceConfig, maxSide: number): string {
  return JSON.stringify(['surface', maxSide, getSurfaceRasterKey(s)]);
}

/**
 * pdfmake copies an opaque PNG straight into the file but splits and recompresses one with an alpha channel in
 * JS, which is most of its run time. A screen can be flattened on white without a visible change, unless
 * removed panels must show a custom frame underneath.
 */
export function isScreenImageOpaque(p: Pick<PatternConfig, 'removedPanels'>, hasCustomFrame: boolean): boolean {
  return !hasCustomFrame || p.removedPanels.length === 0;
}

/** True for a PNG data URL with an alpha channel (color type 4 or 6) or interlacing: both are slow to embed. */
export function isSlowPng(dataUrl: string): boolean {
  const prefix = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefix)) return false;
  // Signature (8), IHDR length and type (8), then width, height, depth, color type, ..., interlace
  const head = dataUrl.slice(prefix.length, prefix.length + 40);
  if (head.length < 40) return false;
  const bytes = atob(head);
  const colorType = bytes.charCodeAt(25);
  return colorType === 4 || colorType === 6 || bytes.charCodeAt(28) === 1;
}

export interface SizedCache<V> {
  get: (key: string) => V | undefined;
  set: (key: string, value: V) => void;
  clear: () => void;
}

/** Least recently used cache bounded by the total size of its values; the newest entry always stays. */
export function createSizedCache<V>(maxSize: number, sizeOf: (value: V) => number): SizedCache<V> {
  const entries = new Map<string, V>();
  let total = 0;

  const remove = (key: string) => {
    const value = entries.get(key);
    if (value === undefined) return;
    total -= sizeOf(value);
    entries.delete(key);
  };

  return {
    get(key) {
      const value = entries.get(key);
      if (value !== undefined) {
        entries.delete(key);
        entries.set(key, value);
      }
      return value;
    },
    set(key, value) {
      remove(key);
      entries.set(key, value);
      total += sizeOf(value);
      for (const oldest of entries.keys()) {
        if (total <= maxSize || oldest === key) break;
        remove(oldest);
      }
    },
    clear() {
      entries.clear();
      total = 0;
    },
  };
}
