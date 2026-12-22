import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getBounds, getCanvasResolution, getItemRects, getOffsetLabel } from './canvasCalc';
import { getCanvasLimitError } from './calc';
import { drawPattern } from './drawPattern';
import { preloadPatternLogos } from './logoImage';
import { canvasToPngBlob, sanitizeFileNamePart, saveBlob } from './exportPng';

export function canvasFileName(canvas: CanvasProject, width: number, height: number): string {
  return `Grid-${sanitizeFileNamePart(canvas.name, 'canvas')}-${width}x${height}.png`;
}

/**
 * Draws the canvas layout (black or transparent background, every screen with its TL label)
 * with the top-left corner of the bounds at the origin. The caller sets the size and any scaling.
 */
export function drawCanvasLayout(
  ctx: CanvasRenderingContext2D,
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
): { width: number; height: number } | null {
  const itemRects = getItemRects(canvas.items, patterns);
  const bounds = getBounds(itemRects.map((r) => r.rect));
  if (!bounds) return null;
  const { width, height } = getCanvasResolution(bounds);

  if (!options.transparent) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
  }
  for (const { item, rect } of itemRects) {
    const pattern = patterns.find((p) => p.id === item.patternId);
    if (!pattern) continue;
    ctx.save();
    ctx.translate(rect.x - bounds.minX, rect.y - bounds.minY);
    // The TL label is added only here, in the canvas layout
    drawPattern(ctx, pattern, { offsetLabel: getOffsetLabel(rect, bounds) });
    ctx.restore();
  }
  return { width, height };
}

/**
 * Renders the whole canvas layout at native resolution (not from the downscaled
 * preview textures) and downloads it as a PNG of exactly the Total Resolution.
 */
export async function downloadCanvasPng(
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
): Promise<void> {
  const itemRects = getItemRects(canvas.items, patterns);
  const bounds = getBounds(itemRects.map((r) => r.rect));
  if (!bounds) throw new Error('The canvas is empty: add at least one screen');

  const { width, height } = getCanvasResolution(bounds);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);
  await preloadPatternLogos(patterns);

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  drawCanvasLayout(ctx, canvas, patterns, options);

  saveBlob(await canvasToPngBlob(out), canvasFileName(canvas, width, height));
}
