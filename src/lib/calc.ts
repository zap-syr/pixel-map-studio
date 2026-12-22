import type { PatternConfig } from '../types/pattern';

type SizeFields = Pick<
  PatternConfig,
  'cols' | 'rows' | 'panelResX' | 'panelResY' | 'physicalWidthMm' | 'physicalHeightMm'
>;

export function getTotalResolution(p: SizeFields): { width: number; height: number } {
  return { width: p.cols * p.panelResX, height: p.rows * p.panelResY };
}

/** Physical size of the whole screen in meters (single panel size * panel count). */
export function getPhysicalSizeM(p: SizeFields): { width: number; height: number } {
  return {
    width: (p.cols * p.physicalWidthMm) / 1000,
    height: (p.rows * p.physicalHeightMm) / 1000,
  };
}

/**
 * Panel resolution used to draw the preview: the same width as the real panel, the height
 * follows the physical proportions of the panel (e.g. 500 x 1000 mm gives tall cells).
 * Only the cells change; circles and texts are drawn undistorted at this geometry.
 */
export function getPreviewPanelRes(p: SizeFields): { x: number; y: number } {
  return {
    x: p.panelResX,
    y: Math.max(1, Math.round((p.panelResX * p.physicalHeightMm) / p.physicalWidthMm)),
  };
}

export function formatResolution(p: SizeFields): string {
  const { width, height } = getTotalResolution(p);
  return `${width}x${height}`;
}

/** Practical canvas limits in browsers (Chrome/Firefox). */
export const MAX_CANVAS_SIDE = 16384;
const MAX_CANVAS_AREA = 268_435_456;

/** Returns an error message if a canvas of this size cannot be created, otherwise null. */
export function getCanvasLimitError(width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 1 || height < 1) {
    return 'Invalid canvas size';
  }
  if (width > MAX_CANVAS_SIDE || height > MAX_CANVAS_SIDE) {
    return `Canvas side cannot exceed ${MAX_CANVAS_SIDE} px (got ${width}x${height})`;
  }
  if (width * height > MAX_CANVAS_AREA) {
    return `Canvas area exceeds the browser limit (${width}x${height} px)`;
  }
  return null;
}
