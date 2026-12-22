import type { PatternConfig } from '../types/pattern';
import { formatResolution, getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';
import { preloadPatternLogos } from './logoImage';

/** Pause between consecutive downloads so the browser does not block the burst. */
export const DOWNLOAD_DELAY_MS = 300;

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG (the browser may be out of memory)'));
    }, 'image/png');
  });
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Replaces characters that are unsafe in file names with "_". */
export function sanitizeFileNamePart(name: string, fallback: string): string {
  return name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || fallback;
}

/** Base file name (without extension): Grid-{name}-{WxH}. */
function patternBaseName(p: PatternConfig): string {
  return `Grid-${sanitizeFileNamePart(p.screenName, 'pattern')}-${formatResolution(p)}`;
}

export function patternFileName(p: PatternConfig): string {
  return `${patternBaseName(p)}.png`;
}

/**
 * PNG file names for a batch of base names; duplicates get a numeric suffix (-2, -3, ...). Names that differ only
 * in letter case are duplicates too: Windows and macOS treat them as the same file.
 */
export function uniquePngNames(baseNames: readonly string[]): string[] {
  const used = new Map<string, number>();
  return baseNames.map((base) => {
    const key = base.toLowerCase();
    const count = (used.get(key) ?? 0) + 1;
    used.set(key, count);
    return count === 1 ? `${base}.png` : `${base}-${count}.png`;
  });
}

/** File names for a batch of screens. */
export function uniqueFileNames(patterns: readonly PatternConfig[]): string[] {
  return uniquePngNames(patterns.map(patternBaseName));
}

/** Renders the pattern at native resolution into an offscreen canvas and encodes it as PNG. */
async function renderPatternBlob(p: PatternConfig): Promise<Blob> {
  const { width, height } = getTotalResolution(p);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);
  await preloadPatternLogos([p]);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  drawPattern(ctx, p);

  return canvasToPngBlob(canvas);
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Renders the pattern at native resolution and downloads it as PNG. */
export async function downloadPatternPng(p: PatternConfig): Promise<void> {
  saveBlob(await renderPatternBlob(p), patternFileName(p));
}

/**
 * Downloads each pattern as a separate PNG file, one after another.
 * A failing pattern does not stop the batch; the error lists all failures at the end.
 */
export async function downloadPatternsPng(
  patterns: readonly PatternConfig[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const names = uniqueFileNames(patterns);
  const failures: string[] = [];

  for (const [index, p] of patterns.entries()) {
    const fileName = names[index] ?? patternFileName(p);
    try {
      saveBlob(await renderPatternBlob(p), fileName);
    } catch (err) {
      failures.push(`${fileName}: ${err instanceof Error ? err.message : 'export failed'}`);
    }
    onProgress?.(index + 1, patterns.length);
    if (index < patterns.length - 1) await sleep(DOWNLOAD_DELAY_MS);
  }

  if (failures.length > 0) throw new Error(`Failed to save ${failures.length} file(s):\n${failures.join('\n')}`);
}
