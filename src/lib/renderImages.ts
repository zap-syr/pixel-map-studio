/**
 * The pictures of the PDF, drawn straight at print size: no canvas is ever as large as the content, so the
 * size limits of the PNG exports do not apply.
 */
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { getTotalResolution } from './calc';
import { drawCanvasLayout, getCanvasExportSize } from './exportCanvas';
import { drawPattern } from './drawPattern';
import { drawSurfacePicture, releaseCanvas } from './drawProjection';
import { blobToDataUrl } from './imageFile';
import { isSlowPng } from './pdfImages';
import { getSurfaceMetrics } from './projection';
import { encodeRgbPng } from './rgbPng';

/** An image for the PDF: a data URL plus the native resolution of the content. */
export interface RenderedImage {
  dataUrl: string;
  /** Native resolution of the screen, canvas or upload, in px. */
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

/**
 * PNG without an alpha channel, composited on white. The content is drawn on a normal canvas first: text drawn
 * straight onto an opaque one may get colored subpixel antialiasing.
 */
export function toOpaquePngDataUrl(source: CanvasImageSource, width: number, height: number): Promise<string> {
  const { canvas, ctx } = createCanvas(width, height, { alpha: false, willReadFrequently: true });
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  // An older browser keeps the alpha channel: a slower build, the same document
  if (typeof CompressionStream === 'undefined') return Promise.resolve(canvas.toDataURL('image/png'));
  const { data } = ctx.getImageData(0, 0, width, height);
  releaseCanvas(canvas);
  return encodeRgbPng(data, width, height).then(blobToDataUrl);
}

/** An uploaded picture with its size; one with an alpha channel is flattened on the white page. */
export async function loadOpaqueImage(dataUrl: string): Promise<RenderedImage> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const { naturalWidth: width, naturalHeight: height } = image;
  return { dataUrl: isSlowPng(dataUrl) ? await toOpaquePngDataUrl(image, width, height) : dataUrl, width, height };
}

/** Flattens a finished drawing and frees its canvas. */
async function finish(canvas: HTMLCanvasElement, width: number, height: number): Promise<RenderedImage> {
  const dataUrl = await toOpaquePngDataUrl(canvas, canvas.width, canvas.height);
  releaseCanvas(canvas);
  return { dataUrl, width, height };
}

/** Renders a screen directly at print size (no native-size canvas, no TL label). */
export async function renderPatternImage(p: PatternConfig, maxSide: number): Promise<RenderedImage> {
  const { width, height } = getTotalResolution(p);
  const { canvas, ctx } = createScaledCanvas(width, height, maxSide);
  drawPattern(ctx, p);
  return finish(canvas, width, height);
}

/**
 * Renders the whole surface, as in its PNG (no blend ramps), at print size. The logo must be decoded before.
 */
export async function renderSurfaceImage(s: SurfaceConfig, maxSide: number): Promise<RenderedImage> {
  const metrics = getSurfaceMetrics(s);
  const { width, height } = metrics;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  // Rounded down: a canvas larger than the drawing would end in a half transparent row
  const { canvas, ctx } = createCanvas(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)));
  drawSurfacePicture(ctx, s, metrics, { scale });
  return finish(canvas, width, height);
}

/** Renders the composed canvas at print size, with TL labels of `labelSize` canvas px. */
export async function renderCanvasImage(
  canvasProject: CanvasProject,
  patterns: readonly PatternConfig[],
  maxSide: number,
  labelSize: number,
): Promise<RenderedImage> {
  const size = getCanvasExportSize(canvasProject, patterns);
  if (!size) throw new Error(`The canvas "${canvasProject.name}" is empty`);
  const { canvas, ctx } = createScaledCanvas(size.width, size.height, maxSide);
  drawCanvasLayout(ctx, canvasProject, patterns, { transparent: false, labelSize });
  return finish(canvas, size.width, size.height);
}
