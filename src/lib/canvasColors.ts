/**
 * Colors of the interactive canvas (Konva draws on a <canvas>, so Tailwind classes do not reach it).
 * The values live in index.css as `--canvas-*` custom properties that alias the design tokens; they are read
 * at runtime so the canvas follows the tokens. The fallbacks below only apply when a property is missing.
 */
export interface CanvasColors {
  /** Stage background. */
  background: string;
  gridMinor: string;
  gridMajor: string;
  /** The x and y axes through the origin. */
  axis: string;
  /** Outline of a screen that is not selected. */
  outline: string;
  /** Outline of selected screens, the group box and the marquee. */
  selection: string;
  marqueeFill: string;
  /** Caption above a screen (name, size, position). */
  caption: string;
  /** Backing of that caption, so it reads over patterns. */
  captionBackground: string;
  /** Frame and label of the total canvas size. */
  total: string;
  /** Snap guide lines. */
  guide: string;
  /** Picture of an output: black, as the wall without a signal. */
  raster: string;
  /** Border of an output. */
  frame: string;
  /** Border and hatch outline of what is wrong. */
  error: string;
  /** Backing of a label that lies on a pattern. */
  labelBackground: string;
  /** The two stripes of the hatch over what is outside an output. */
  hatch: string;
  hatchBackground: string;
}

const PROPERTY: Record<keyof CanvasColors, string> = {
  background: '--canvas-bg',
  gridMinor: '--canvas-grid-minor',
  gridMajor: '--canvas-grid-major',
  axis: '--canvas-axis',
  outline: '--canvas-outline',
  selection: '--canvas-selection',
  marqueeFill: '--canvas-selection-fill',
  caption: '--canvas-caption',
  captionBackground: '--canvas-caption-bg',
  total: '--canvas-total',
  guide: '--canvas-guide',
  raster: '--canvas-raster',
  frame: '--canvas-frame',
  error: '--canvas-error',
  labelBackground: '--canvas-label-bg',
  hatch: '--canvas-hatch',
  hatchBackground: '--canvas-hatch-bg',
};

/** Mirror of the dark palette in index.css. */
export const FALLBACK_CANVAS_COLORS: CanvasColors = {
  background: '#0d0d0f',
  gridMinor: '#1f1f24',
  gridMajor: '#26262c',
  axis: '#4a4a55',
  outline: '#f2f2f4',
  selection: '#6ea8ff',
  marqueeFill: 'rgba(110, 168, 255, 0.14)',
  caption: '#a0a0ab',
  captionBackground: '#17171a',
  total: '#fbbf24',
  guide: '#f472b6',
  raster: '#000000',
  frame: '#6b6b78',
  error: '#f87171',
  labelBackground: 'rgba(13, 13, 15, 0.86)',
  hatch: 'rgba(248, 113, 113, 0.85)',
  hatchBackground: 'rgba(127, 29, 29, 0.55)',
};

/** Reads every canvas color through `read` (a custom property name to its value); blank values fall back. */
export function readCanvasColors(read: (property: string) => string): CanvasColors {
  const colors = { ...FALLBACK_CANVAS_COLORS };
  for (const key of Object.keys(PROPERTY) as Array<keyof CanvasColors>) {
    const value = read(PROPERTY[key]).trim();
    if (value !== '') colors[key] = value;
  }
  return colors;
}

export function sameCanvasColors(a: CanvasColors, b: CanvasColors): boolean {
  return (Object.keys(PROPERTY) as Array<keyof CanvasColors>).every((key) => a[key] === b[key]);
}

/** Colors currently defined on the root element. */
export function readDocumentCanvasColors(root: HTMLElement = document.documentElement): CanvasColors {
  const style = getComputedStyle(root);
  return readCanvasColors((property) => style.getPropertyValue(property));
}
