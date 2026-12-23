import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getBounds, getCanvasResolution, getItemRects, getOffsetLabel } from './canvasCalc';
import { getCanvasLimitError } from './calc';
import { drawPattern } from './drawPattern';
import { preloadPatternLogos } from './logoImage';
import { canvasToPngBlob, createDrawingCanvas, downloadBatch, sanitizeFileNamePart, saveBlob, uniquePngNames } from './exportPng';
import { getExportLabel, getExportTargets } from './exportTargets';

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

/**
 * What the Canvas export button saves: the checked canvases (or the active one) that have screens, empty ones are
 * skipped. With none left there is nothing to export and the label keeps naming what was picked.
 */
export function getCanvasExportPlan(
  canvases: readonly CanvasProject[],
  patterns: readonly PatternConfig[],
  checkedIds: ReadonlySet<string>,
  activeId: string,
): { targets: CanvasProject[]; label: string } {
  const picked = getExportTargets(
    canvases,
    (c) => checkedIds.has(c.id),
    (c) => c.id === activeId,
  );
  const targets = picked.filter((c) => getCanvasExportSize(c, patterns) !== null);
  const names = (targets.length > 0 ? targets : picked).map((c) => c.name);
  return { targets, label: getExportLabel(names, 'canvas', 'canvases') };
}

/** File names for a batch; canvases with the same name and size get a numeric suffix (-2, -3, ...). */
export function uniqueCanvasFileNames(
  canvases: readonly CanvasProject[],
  patterns: readonly PatternConfig[],
): string[] {
  return uniquePngNames(
    canvases.map((canvas) => {
      const size = getCanvasExportSize(canvas, patterns);
      return canvasFileName(canvas, size?.width ?? 0, size?.height ?? 0).replace(/\.png$/, '');
    }),
  );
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

  const { canvas: out, ctx } = createDrawingCanvas(width, height);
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
  await downloadBatch(
    canvases.map((canvas, index) => ({
      fileName: names[index] ?? `Grid-canvas-${index + 1}.png`,
      label: canvas.name || 'Untitled',
      render: () => renderCanvasBlob(canvas, patterns, options),
    })),
    onProgress,
  );
}
