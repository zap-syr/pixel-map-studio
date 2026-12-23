import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { getCanvasLimitError, getTotalResolution } from './calc';
import { getBounds, getCanvasResolution, getItemRects } from './canvasCalc';
import { drawCanvasLayout } from './exportCanvas';
import { drawPattern } from './drawPattern';
import { drawSurfacePicture, releaseCanvas } from './drawProjection';
import { canvasToPngBlob } from './exportPng';
import { getSurfaceMetrics } from './projection';
import { encodeRgbPng } from './rgbPng';

/** An image for the PDF: PNG data URL plus the native resolution of the content. */
export interface RenderedImage {
  dataUrl: string;
  /** Native resolution of the screen or canvas, in px. */
  width: number;
  height: number;
}

function createCanvas(width: number, height: number, options?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', options);
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

function createScaledCanvas(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const { canvas, ctx } = createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  // Draw in native coordinates; the transform shrinks everything to the print size
  ctx.scale(canvas.width / width, canvas.height / height);
  return { canvas, ctx };
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Failed to read the rendered image'));
    reader.readAsDataURL(blob);
  });
}

/**
 * PNG without an alpha channel, composited on white. The content is drawn on a normal canvas first: text drawn
 * straight onto an opaque one may get colored subpixel antialiasing.
 */
function toOpaquePngDataUrl(source: CanvasImageSource, width: number, height: number): Promise<string> {
  const { canvas, ctx } = createCanvas(width, height, { alpha: false, willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0);
  // An older browser keeps the alpha channel: a slower build, the same document
  if (typeof CompressionStream === 'undefined') return Promise.resolve(canvas.toDataURL('image/png'));
  const { data } = ctx.getImageData(0, 0, width, height);
  return encodeRgbPng(data, width, height).then(toDataUrl);
}

/** The same picture as `dataUrl` on the white page, without the alpha channel. */
export async function flattenImage(dataUrl: string): Promise<string> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  return toOpaquePngDataUrl(image, image.naturalWidth, image.naturalHeight);
}

/** Renders a screen directly at print size (no native-size canvas, no TL label). */
export async function renderPatternImage(p: PatternConfig, maxSide: number, opaque: boolean): Promise<RenderedImage> {
  const { width, height } = getTotalResolution(p);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(`${p.screenName || 'Untitled'}: ${limitError}`);
  const { canvas, ctx } = createScaledCanvas(width, height, maxSide);
  drawPattern(ctx, p);
  const dataUrl = opaque
    ? await toOpaquePngDataUrl(canvas, canvas.width, canvas.height)
    : // Not `toDataURL`: it blocks the main thread while it compresses
      await canvasToPngBlob(canvas).then(toDataUrl);
  return { dataUrl, width, height };
}

/**
 * Renders the whole surface, as in its PNG (no blend ramps), at print size. The logo must be decoded before.
 */
export async function renderSurfaceImage(s: SurfaceConfig, maxSide: number): Promise<RenderedImage> {
  const metrics = getSurfaceMetrics(s);
  const { width, height } = metrics;
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(`${s.name || 'Untitled'}: ${limitError}`);
  const scale = Math.min(1, maxSide / Math.max(width, height));
  // Rounded down: a canvas larger than the drawing would end in a half transparent row
  const { canvas, ctx } = createCanvas(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  drawSurfacePicture(ctx, s, metrics, { scale });
  // The picture has no transparent parts
  const dataUrl = await toOpaquePngDataUrl(canvas, canvas.width, canvas.height);
  releaseCanvas(canvas);
  return { dataUrl, width, height };
}

/** Renders the composed canvas (with TL labels) at print size. */
export async function renderCanvasImage(
  canvasProject: CanvasProject,
  patterns: readonly PatternConfig[],
  maxSide: number,
): Promise<RenderedImage> {
  const bounds = getBounds(getItemRects(canvasProject.items, patterns).map((r) => r.rect));
  if (!bounds) throw new Error(`The canvas "${canvasProject.name}" is empty`);
  const size = getCanvasResolution(bounds);
  const limitError = getCanvasLimitError(size.width, size.height);
  if (limitError) throw new Error(`${canvasProject.name}: ${limitError}`);

  const { canvas, ctx } = createScaledCanvas(size.width, size.height, maxSide);
  drawCanvasLayout(ctx, canvasProject, patterns, { transparent: false });
  // The layout has a black background, so flattening changes nothing but the file format
  const dataUrl = await toOpaquePngDataUrl(canvas, canvas.width, canvas.height);
  return { dataUrl, width: size.width, height: size.height };
}
