/** PNG of the outputs of output maps: one picture per output, pixel for pixel at its size. */
import type { Rect } from '../types/canvas';
import type { MediaOutput, OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';
import { releaseCanvas } from './drawProjection';
import {
  canvasToPngBlob,
  createDrawingCanvas,
  downloadBatch,
  sanitizeFileNamePart,
  saveBlob,
  uniquePngNames,
} from './exportPng';
import { getExportLabel, getExportTargets } from './exportTargets';
import { preloadPatternLogos } from './logoImage';
import { intersectRects } from './outputMap/geometry';
import { getOutputDrawPlan, getSourcePart } from './outputMap/report';

export interface OutputTarget {
  map: OutputMap;
  output: MediaOutput;
}

export interface OutputExportPlan {
  /** Every output of the picked maps, in the order of the lists. */
  targets: OutputTarget[];
  /** Names the picked maps. */
  label: string;
  /** Why there is nothing to export. */
  reason?: string;
}

/** What the export button of the Outputs view saves: the outputs of the checked maps, or of the active one. */
export function getOutputExportPlan(
  maps: readonly OutputMap[],
  checkedIds: ReadonlySet<string>,
  activeId: string,
): OutputExportPlan {
  const picked = getExportTargets(
    maps,
    (m) => checkedIds.has(m.id),
    (m) => m.id === activeId,
  );
  const targets = picked.flatMap((map) => map.outputs.map((output) => ({ map, output })));
  if (picked.length === 0) return { targets, label: 'Export map', reason: 'There is no output map yet' };
  const label = getExportLabel(
    picked.map((m) => m.name || 'Untitled'),
    'map',
    'maps',
  );
  return { targets, label, reason: targets.length === 0 ? 'Add outputs to the map first' : undefined };
}

/** Output-{map}-{output}-{W}x{H}, without extension. */
function outputBaseName({ map, output }: OutputTarget): string {
  return [
    'Output',
    sanitizeFileNamePart(map.name, 'map'),
    sanitizeFileNamePart(output.name.replace(/\s+/g, ''), 'OUT'),
    `${output.width}x${output.height}`,
  ].join('-');
}

export const outputFileName = (target: OutputTarget): string => `${outputBaseName(target)}.png`;

export function uniqueOutputFileNames(targets: readonly OutputTarget[]): string[] {
  return uniquePngNames(targets.map(outputBaseName));
}

/**
 * Draws the output at its own size. A screen is drawn upright on a canvas of its own, as in its PNG, and its
 * slices are copied from there without smoothing: a turned or cut slice holds the very pixels of the screen. Only
 * a screen too large for a canvas is drawn part by part.
 */
export function drawOutput(
  ctx: CanvasRenderingContext2D,
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  { transparent }: { transparent: boolean },
  createCanvas: typeof createDrawingCanvas = createDrawingCanvas,
): void {
  const { width, height, items } = getOutputDrawPlan(output, patterns);
  if (!transparent) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, width, height);
  }
  const byId = new Map(patterns.map((p) => [p.id, p]));
  const screens = new Map<string, HTMLCanvasElement>();
  const render = (pattern: PatternConfig, area: Rect): HTMLCanvasElement => {
    const { canvas, ctx: own } = createCanvas(area.width, area.height);
    own.translate(-area.x, -area.y);
    drawPattern(own, pattern);
    return canvas;
  };
  for (const item of items) {
    const pattern = byId.get(item.patternId);
    const shown = intersectRects(item.destination, { x: 0, y: 0, width, height });
    if (!pattern || !shown) continue;
    const part = getSourcePart(item, shown);
    const size = getTotalResolution(pattern);
    const whole = getCanvasLimitError(size.width, size.height) === null;
    const from = whole ? { x: 0, y: 0, ...size } : part;
    let tile = screens.get(pattern.id);
    if (!tile) {
      tile = render(pattern, from);
      // Kept for the other slices of the screen
      if (whole) screens.set(pattern.id, tile);
    }
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.transform(...item.matrix);
    ctx.drawImage(tile, part.x - from.x, part.y - from.y, part.width, part.height, part.x, part.y, part.width, part.height);
    ctx.restore();
    if (!whole) releaseCanvas(tile);
  }
  for (const tile of screens.values()) releaseCanvas(tile);
}

async function renderOutputBlob(
  { output }: OutputTarget,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
): Promise<Blob> {
  const limitError = getCanvasLimitError(output.width, output.height);
  if (limitError) throw new Error(limitError);
  const used = new Set(output.slices.map((s) => s.patternId));
  await preloadPatternLogos(patterns.filter((p) => used.has(p.id)));

  const { canvas, ctx } = createDrawingCanvas(output.width, output.height);
  try {
    drawOutput(ctx, output, patterns, options);
    return await canvasToPngBlob(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}

/** Renders one output and downloads it as PNG. */
export async function downloadOutputPng(
  target: OutputTarget,
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
): Promise<void> {
  await saveBlob(await renderOutputBlob(target, patterns, options), outputFileName(target));
}

/** One PNG per output; a failing one does not stop the batch. */
export async function downloadOutputsPng(
  targets: readonly OutputTarget[],
  patterns: readonly PatternConfig[],
  options: { transparent: boolean },
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const names = uniqueOutputFileNames(targets);
  return downloadBatch(
    targets.map((target, i) => ({
      fileName: names[i] ?? outputFileName(target),
      label: `${target.map.name || 'Untitled'}: ${target.output.name}`,
      render: () => renderOutputBlob(target, patterns, options),
    })),
    onProgress,
  );
}
