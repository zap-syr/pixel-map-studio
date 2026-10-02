import type { PatternConfig } from '../types/pattern';
import { formatResolution, getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG (the browser may be out of memory)'));
    }, 'image/png');
  });
}

export function patternFileName(p: PatternConfig): string {
  const safeName = p.screenName.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'pattern';
  return `Grid-${safeName}-${formatResolution(p)}.png`;
}

/** Renders the pattern at native resolution into an offscreen canvas and downloads it as PNG. */
export async function downloadPatternPng(p: PatternConfig): Promise<void> {
  const { width, height } = getTotalResolution(p);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  drawPattern(ctx, p);

  const blob = await toBlob(canvas);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = patternFileName(p);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
