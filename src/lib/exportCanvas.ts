import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getBounds, getCanvasResolution, getItemRects, getOffsetLabel } from './canvasCalc';
import { getCanvasLimitError } from './calc';
import { drawPattern } from './drawPattern';
import { preloadPatternLogos } from './logoImage';
import { DOWNLOAD_DELAY_MS, canvasToPngBlob, sanitizeFileNamePart, saveBlob, sleep } from './exportPng';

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

/** Size of the exported image; null when the canvas has no screens. */
export function getCanvasExportSize(
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
): { width: number; height: number } | null {
  const bounds = getBounds(getItemRects(canvas.items, patterns).map((r) => r.rect));
  return bounds ? getCanvasResolution(bounds) : null;
}

/** File names for a batch; canvases with the same name and size get a numeric suffix (-2, -3, ...). */
export function uniqueCanvasFileNames(
  canvases: readonly CanvasProject[],
  patterns: readonly PatternConfig[],
): string[] {
  const used = new Map<string, number>();
  return canvases.map((canvas) => {
    const size = getCanvasExportSize(canvas, patterns);
    const base = canvasFileName(canvas, size?.width ?? 0, size?.height ?? 0).replace(/\.png$/, '');
    const count = (used.get(base) ?? 0) + 1;
    used.set(base, count);
    return count === 1 ? `${base}.png` : `${base}-${count}.png`;
  });
}

/** Renders the whole canvas layout at native resolution (not from the downscaled preview textures). */
async function renderCanvasBlob(
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
): Promise<Blob> {
  const size = getCanvasExportSize(canvas, patterns);
  if (!size) throw new Error('The canvas is empty: add at least one screen');

  const { width, height } = size;
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);
  await preloadPatternLogos(patterns);

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const ctx = out.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');

  drawCanvasLayout(ctx, canvas, patterns, options);
  return canvasToPngBlob(out);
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
  const blob = await renderCanvasBlob(canvas, patterns, options);
  const size = getCanvasExportSize(canvas, patterns);
  saveBlob(blob, canvasFileName(canvas, size?.width ?? 0, size?.height ?? 0));
}

/**
 * Downloads each canvas as a separate PNG, one after another (same pacing as the multi-screen export).
 * A failing canvas does not stop the batch; the error lists all failures at the end.
 */
export async function downloadCanvasesPng(
  canvases: readonly CanvasProject[],
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const names = uniqueCanvasFileNames(canvases, patterns);
  const failures: string[] = [];

  for (const [index, canvas] of canvases.entries()) {
    try {
      saveBlob(await renderCanvasBlob(canvas, patterns, options), names[index] ?? `Grid-canvas-${index + 1}.png`);
    } catch (err) {
      failures.push(`${canvas.name || 'Untitled'}: ${err instanceof Error ? err.message : 'export failed'}`);
    }
    onProgress?.(index + 1, canvases.length);
    if (index < canvases.length - 1) await sleep(DOWNLOAD_DELAY_MS);
  }

  if (failures.length > 0) throw new Error(`Failed to save ${failures.length} file(s):\n${failures.join('\n')}`);
}
