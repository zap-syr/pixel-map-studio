import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import { getCanvasLimitError, getTotalResolution } from './calc';
import { getBounds, getCanvasResolution, getItemRects } from './canvasCalc';
import { drawCanvasLayout } from './exportCanvas';
import { drawPattern } from './drawPattern';

/** An image for the PDF: PNG data URL plus the native resolution of the content. */
export interface RenderedImage {
  dataUrl: string;
  /** Native resolution of the screen or canvas, in px. */
  width: number;
  height: number;
}

function createScaledCanvas(width: number, height: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  // Draw in native coordinates; the transform shrinks everything to the print size
  ctx.scale(canvas.width / width, canvas.height / height);
  return { canvas, ctx };
}

/** Renders a screen directly at print size (no native-size canvas, no TL label). */
export function renderPatternImage(p: PatternConfig, maxSide: number): RenderedImage {
  const { width, height } = getTotalResolution(p);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(`${p.screenName || 'Untitled'}: ${limitError}`);
  const { canvas, ctx } = createScaledCanvas(width, height, maxSide);
  drawPattern(ctx, p);
  return { dataUrl: canvas.toDataURL('image/png'), width, height };
}

/** Renders the composed canvas (with TL labels) at print size. */
export function renderCanvasImage(
  canvasProject: CanvasProject,
  patterns: readonly PatternConfig[],
  maxSide: number,
): RenderedImage {
  const bounds = getBounds(getItemRects(canvasProject.items, patterns).map((r) => r.rect));
  if (!bounds) throw new Error(`The canvas "${canvasProject.name}" is empty`);
  const size = getCanvasResolution(bounds);
  const limitError = getCanvasLimitError(size.width, size.height);
  if (limitError) throw new Error(`${canvasProject.name}: ${limitError}`);

  const { canvas, ctx } = createScaledCanvas(size.width, size.height, maxSide);
  drawCanvasLayout(ctx, canvasProject, patterns, { transparent: false });
  return { dataUrl: canvas.toDataURL('image/png'), width: size.width, height: size.height };
}
