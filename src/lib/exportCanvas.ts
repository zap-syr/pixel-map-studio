import type { CanvasProject, Rect } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getBounds, getCanvasResolution, getItemRects, getOffsetLabel } from './canvasCalc';
import { placeCanvasLabels } from './canvasLabels';
import { getCanvasLimitError } from './calc';
import { drawPattern } from './drawPattern';
import { boldFont } from './drawShared';
import { preloadPatternLogos } from './logoImage';
import {
  DEFAULT_PNG_NAMING,
  canvasToPngBlob,
  createDrawingCanvas,
  downloadBatch,
  pngBaseName,
  saveBlob,
  uniquePngNames,
  type PngNaming,
} from './exportPng';
import { getExportLabel, getExportTargets } from './exportTargets';

export function canvasFileName(
  canvas: CanvasProject,
  width: number,
  height: number,
  naming: PngNaming = DEFAULT_PNG_NAMING,
): string {
  return `${pngBaseName(canvas.name, 'canvas', `${width}x${height}`, naming)}.png`;
}

/** Labels of a given size over the finished picture, instead of the ones each screen draws by its own size. */
function drawPrintLabels(
  ctx: CanvasRenderingContext2D,
  rects: readonly Rect[],
  texts: readonly string[],
  fontSize: number,
): void {
  ctx.save();
  ctx.font = boldFont(100);
  const labels = placeCanvasLabels(rects, texts, fontSize, (text) => ctx.measureText(text).width / 100);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (const { box, fontSize: size, text } of labels) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.82)';
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.fillStyle = '#ffffff';
    ctx.font = boldFont(size);
    ctx.fillText(text, box.x + size * 0.3, box.y + box.height / 2);
  }
  ctx.restore();
}

/**
 * Draws the canvas layout (black or transparent background, every screen with its TL label)
 * with the top-left corner of the bounds at the origin. The caller sets the size and any scaling.
 * With `labelSize` (canvas px) the labels get that size; the PDF uses it.
 */
export function drawCanvasLayout(
  ctx: CanvasRenderingContext2D,
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean; labelSize?: number },
): { width: number; height: number } | null {
  const itemRects = getItemRects(canvas.items, patterns);
  const bounds = getBounds(itemRects.map((r) => r.rect));
  if (!bounds) return null;
  const { width, height } = getCanvasResolution(bounds);

  if (!options.transparent) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
  }
  const { labelSize } = options;
  for (const { item, rect } of itemRects) {
    const pattern = patterns.find((p) => p.id === item.patternId);
    if (!pattern) continue;
    ctx.save();
    ctx.translate(rect.x - bounds.minX, rect.y - bounds.minY);
    // The TL label is added only here, in the canvas layout
    drawPattern(ctx, pattern, labelSize === undefined ? { offsetLabel: getOffsetLabel(rect, bounds) } : {});
    ctx.restore();
  }
  if (labelSize !== undefined) {
    drawPrintLabels(
      ctx,
      itemRects.map(({ rect }) => ({ ...rect, x: rect.x - bounds.minX, y: rect.y - bounds.minY })),
      itemRects.map(({ rect }) => getOffsetLabel(rect, bounds)),
      labelSize,
    );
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
  naming: PngNaming = DEFAULT_PNG_NAMING,
): string[] {
  return uniquePngNames(
    canvases.map((canvas) => {
      const size = getCanvasExportSize(canvas, patterns);
      return pngBaseName(canvas.name, 'canvas', `${size?.width ?? 0}x${size?.height ?? 0}`, naming);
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
  naming: PngNaming = DEFAULT_PNG_NAMING,
): Promise<void> {
  const blob = await renderCanvasBlob(canvas, patterns, options);
  const size = getCanvasExportSize(canvas, patterns);
  await saveBlob(blob, canvasFileName(canvas, size?.width ?? 0, size?.height ?? 0, naming));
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
  naming: PngNaming = DEFAULT_PNG_NAMING,
): Promise<boolean> {
  const names = uniqueCanvasFileNames(canvases, patterns, naming);
  return downloadBatch(
    canvases.map((canvas, index) => ({
      fileName: names[index] ?? `Grid-canvas-${index + 1}.png`,
      label: canvas.name || 'Untitled',
      render: () => renderCanvasBlob(canvas, patterns, options),
    })),
    onProgress,
  );
}
