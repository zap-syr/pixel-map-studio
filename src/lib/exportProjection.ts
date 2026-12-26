import type { SurfaceConfig } from '../types/surface';
import { getCanvasLimitError } from './calc';
import { drawProjectorOutput, drawSurfacePicture, releaseCanvas } from './drawProjection';
import { canvasToPngBlob, createDrawingCanvas, downloadBatch, sanitizeFileNamePart, saveBlob, uniquePngNames } from './exportPng';
import { preloadPatternLogos } from './logoImage';
import { getProjectorName, getSurfaceMetrics } from './projection';
import { formatDecimal } from './projectionLayout';
import { formatFeetForFileName, type Units } from './units';

/** One projector of a surface, by its index (row by row, from 0). */
export interface ProjectorTarget {
  surface: SurfaceConfig;
  index: number;
}

/** All projectors of the surfaces that are split between projectors, in list order. */
export function getProjectorTargets(surfaces: readonly SurfaceConfig[]): ProjectorTarget[] {
  return surfaces
    .filter((s) => s.mode === 'projectors')
    .flatMap((surface) => getSurfaceMetrics(surface).crops.map(({ index }) => ({ surface, index })));
}

/** Projection-{name}-{W}x{H}m-{pixels} (in feet `32ft10inx13ft1in`), without extension. */
function surfaceBaseName(s: SurfaceConfig, units: Units): string {
  const { width, height } = getSurfaceMetrics(s);
  const size =
    units === 'metric'
      ? `${formatDecimal(s.widthM)}x${formatDecimal(s.heightM)}m`
      : `${formatFeetForFileName(s.widthM)}x${formatFeetForFileName(s.heightM)}`;
  return `Projection-${sanitizeFileNamePart(s.name, 'surface')}-${size}-${width}x${height}`;
}

/** Projection-{surface}-{projector}-{its resolution}, without extension. */
function projectorBaseName({ surface, index }: ProjectorTarget): string {
  const crop = getSurfaceMetrics(surface).crops[index];
  const projector = getProjectorName(surface, index).replace(/\s+/g, '');
  return [
    'Projection',
    sanitizeFileNamePart(surface.name, 'surface'),
    sanitizeFileNamePart(projector, `PJ${index + 1}`),
    `${crop?.width ?? 0}x${crop?.height ?? 0}`,
  ].join('-');
}

export function surfaceFileName(s: SurfaceConfig, units: Units): string {
  return `${surfaceBaseName(s, units)}.png`;
}

export function projectorFileName(target: ProjectorTarget): string {
  return `${projectorBaseName(target)}.png`;
}

export function uniqueSurfaceFileNames(surfaces: readonly SurfaceConfig[], units: Units): string[] {
  return uniquePngNames(surfaces.map((s) => surfaceBaseName(s, units)));
}

export function uniqueProjectorFileNames(targets: readonly ProjectorTarget[]): string[] {
  return uniquePngNames(targets.map(projectorBaseName));
}

/** Draws into a canvas of its own and encodes it; the pixels are freed at once, a batch holds many large ones. */
async function renderBlob(
  s: SurfaceConfig,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): Promise<Blob> {
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);
  await preloadPatternLogos([s]);

  const { canvas, ctx } = createDrawingCanvas(width, height);
  try {
    draw(ctx);
    return await canvasToPngBlob(canvas);
  } finally {
    releaseCanvas(canvas);
  }
}

function renderSurfaceBlob(s: SurfaceConfig, units: Units): Promise<Blob> {
  const metrics = getSurfaceMetrics(s);
  return renderBlob(s, metrics.width, metrics.height, (ctx) => drawSurfacePicture(ctx, s, metrics, { units }));
}

function renderProjectorBlob({ surface, index }: ProjectorTarget, units: Units): Promise<Blob> {
  const metrics = getSurfaceMetrics(surface);
  const crop = metrics.crops[index];
  return renderBlob(surface, crop?.width ?? 0, crop?.height ?? 0, (ctx) =>
    drawProjectorOutput(ctx, surface, metrics, index, { units }),
  );
}

/** Renders the whole surface at native resolution and downloads it as PNG. */
export async function downloadSurfacePng(s: SurfaceConfig, units: Units): Promise<void> {
  await saveBlob(await renderSurfaceBlob(s, units), surfaceFileName(s, units));
}

/** Downloads the image of one projector. */
export async function downloadProjectorPng(target: ProjectorTarget, units: Units): Promise<void> {
  await saveBlob(await renderProjectorBlob(target, units), projectorFileName(target));
}

/** One PNG per surface; a failing surface (for example a too large one) does not stop the batch. */
export async function downloadSurfacesPng(
  surfaces: readonly SurfaceConfig[],
  units: Units,
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const names = uniqueSurfaceFileNames(surfaces, units);
  return downloadBatch(
    surfaces.map((s, i) => {
      const fileName = names[i] ?? surfaceFileName(s, units);
      return { fileName, label: fileName, render: () => renderSurfaceBlob(s, units) };
    }),
    onProgress,
  );
}

/** One PNG per projector. */
export async function downloadProjectorsPng(
  targets: readonly ProjectorTarget[],
  units: Units,
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const names = uniqueProjectorFileNames(targets);
  return downloadBatch(
    targets.map((target, i) => {
      const fileName = names[i] ?? projectorFileName(target);
      return { fileName, label: fileName, render: () => renderProjectorBlob(target, units) };
    }),
    onProgress,
  );
}
