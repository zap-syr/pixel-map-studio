import type { PatternConfig } from '../types/pattern';
import { formatResolution, getCanvasLimitError, getTotalResolution } from './calc';
import { drawPattern } from './drawPattern';
import { preloadPatternLogos } from './logoImage';
import { DEFAULT_PNG_NAME, fillTemplate } from './nameTemplate';
import { getDesktop, openBatchFolder, saveNative, type BatchWriter } from './platform';

/** Pause between consecutive downloads so the browser does not block the burst. */
const DOWNLOAD_DELAY_MS = 300;

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to create PNG (the browser may be out of memory)'));
    }, 'image/png');
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Replaces characters that are unsafe in file names with "_". */
export function sanitizeFileNamePart(name: string, fallback: string): string {
  return name.trim().replace(/[^\p{L}\p{N}_-]+/gu, '_') || fallback;
}

/** How the PNGs of screens and canvases are named: the template of the settings and what is true for all of them. */
export interface PngNaming {
  template: string;
  project: string;
  /** YYYY-MM-DD */
  date: string;
}

export const DEFAULT_PNG_NAMING: PngNaming = { template: DEFAULT_PNG_NAME, project: '', date: '' };

/**
 * Base file name (without extension) of a screen or canvas of this name and size. An empty value leaves nothing;
 * `fallback` is for a template that then has nothing left.
 */
export function pngBaseName(name: string, fallback: string, size: string, naming: PngNaming): string {
  const values = {
    name: sanitizeFileNamePart(name, ''),
    size,
    project: sanitizeFileNamePart(naming.project, ''),
    date: naming.date,
  };
  return fillTemplate(naming.template, values, fallback);
}

const patternBaseName = (p: PatternConfig, naming: PngNaming): string =>
  pngBaseName(p.screenName, 'pattern', formatResolution(p), naming);

export function patternFileName(p: PatternConfig, naming = DEFAULT_PNG_NAMING): string {
  return `${patternBaseName(p, naming)}.png`;
}

/**
 * PNG file names for a batch of base names; duplicates get a numeric suffix (-2, -3, ...), one that no other name
 * of the batch has taken. Names that differ only in letter case are duplicates too: Windows and macOS treat them
 * as the same file.
 */
export function uniquePngNames(baseNames: readonly string[]): string[] {
  const used = new Set<string>();
  return baseNames.map((base) => {
    let name = base;
    for (let count = 2; used.has(name.toLowerCase()); count++) name = `${base}-${count}`;
    used.add(name.toLowerCase());
    return `${name}.png`;
  });
}

/** File names for a batch of screens. */
export function uniqueFileNames(patterns: readonly PatternConfig[], naming = DEFAULT_PNG_NAMING): string[] {
  return uniquePngNames(patterns.map((p) => patternBaseName(p, naming)));
}

/** An offscreen canvas of the given size to draw an export into. */
export function createDrawingCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return { canvas, ctx };
}

interface BatchJob {
  fileName: string;
  /** How the job is named in the error list. */
  label: string;
  render: () => Promise<Blob>;
}

/**
 * Renders and saves one file after another. In the desktop app the folder for all of them is asked for first;
 * false means the user cancelled that and nothing was saved.
 * A failing job does not stop the batch; the error lists all failures at the end.
 */
export async function downloadBatch(
  jobs: readonly BatchJob[],
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const desktop = getDesktop();
  /** The save dialog of a single file was cancelled. */
  let cancelled = false;
  let write: BatchWriter = async (blob, fileName) => {
    if ((await saveBlob(blob, fileName)) === null) cancelled = true;
  };
  // A single file gets the ordinary save dialog
  if (desktop && jobs.length > 1) {
    const chosen = await openBatchFolder(desktop, jobs.map((job) => job.fileName));
    if (!chosen) return false;
    write = chosen;
  }

  const failures: string[] = [];

  for (const [index, job] of jobs.entries()) {
    try {
      await write(await job.render(), job.fileName);
    } catch (err) {
      failures.push(`${job.label}: ${err instanceof Error ? err.message : 'export failed'}`);
    }
    onProgress?.(index + 1, jobs.length);
    // Only the browser needs the pause
    if (!desktop && index < jobs.length - 1) await sleep(DOWNLOAD_DELAY_MS);
  }

  if (failures.length > 0) throw new Error(`Failed to save ${failures.length} file(s):\n${failures.join('\n')}`);
  return !cancelled;
}

/** Renders the pattern at native resolution into an offscreen canvas and encodes it as PNG. */
async function renderPatternBlob(p: PatternConfig): Promise<Blob> {
  const { width, height } = getTotalResolution(p);
  const limitError = getCanvasLimitError(width, height);
  if (limitError) throw new Error(limitError);
  await preloadPatternLogos([p]);

  const { canvas, ctx } = createDrawingCanvas(width, height);
  drawPattern(ctx, p);

  return canvasToPngBlob(canvas);
}

/**
 * Saves a file: a download in the browser, the native save dialog in the desktop app. Returns the name it was
 * saved under, null when the user cancelled the dialog.
 */
export async function saveBlob(blob: Blob, fileName: string): Promise<string | null> {
  const desktop = getDesktop();
  if (desktop) return saveNative(desktop, blob, fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return fileName;
}

/** Renders the pattern at native resolution and downloads it as PNG. */
export async function downloadPatternPng(p: PatternConfig, naming = DEFAULT_PNG_NAMING): Promise<void> {
  await saveBlob(await renderPatternBlob(p), patternFileName(p, naming));
}

/**
 * Downloads each pattern as a separate PNG file, one after another.
 * A failing pattern does not stop the batch; the error lists all failures at the end.
 */
export async function downloadPatternsPng(
  patterns: readonly PatternConfig[],
  onProgress?: (done: number, total: number) => void,
  naming = DEFAULT_PNG_NAMING,
): Promise<boolean> {
  const names = uniqueFileNames(patterns, naming);
  return downloadBatch(
    patterns.map((p, index) => {
      const fileName = names[index] ?? patternFileName(p, naming);
      return { fileName, label: fileName, render: () => renderPatternBlob(p) };
    }),
    onProgress,
  );
}
