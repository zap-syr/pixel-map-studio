import type { PatternConfig } from '../types/pattern';

/** Pure layout math of the pattern elements (no canvas), so it can be tested. All sizes are relative. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type GridFields = Pick<
  PatternConfig,
  'cols' | 'rows' | 'panelResX' | 'panelResY' | 'physicalWidthMm' | 'physicalHeightMm'
>;

/** Width of the calibration lines (diagonals, circles). */
export function getCalibrationLineWidth(width: number, height: number): number {
  return Math.max(2, Math.round(Math.min(width, height) / 500));
}

/** Width of the white frame along the outer edge. */
export function getBorderWidth(width: number, height: number): number {
  return Math.max(2, Math.round(Math.min(width, height) / 400));
}

/** Physical side of the square the corner circles fill, mm (Decision 11). */
const CORNER_SQUARE_MM = 1000;

export interface CornerCircles {
  radius: number;
  /** Circle centers: top-left, top-right, bottom-left, bottom-right (duplicates removed). */
  centers: ReadonlyArray<readonly [number, number]>;
}

/**
 * Corner circles fill a physical 1000 x 1000 mm corner square: 2x2 panels of 500 x 500 mm,
 * 2x1 of 500 x 1000 mm, 1x2 of 1000 x 500 mm; larger or odd panels use their own size.
 * The square is clamped to the grid and to half of the screen, and the circle touches the corner.
 */
export function getCornerCircles(p: GridFields, width: number, height: number): CornerCircles {
  const lineWidth = getCalibrationLineWidth(width, height);
  const physW = Math.max(1, p.physicalWidthMm || 500);
  const physH = Math.max(1, p.physicalHeightMm || 500);
  const targetMm = Math.max(CORNER_SQUARE_MM, physW, physH);
  const spanCols = Math.min(p.cols, Math.max(1, Math.round(targetMm / physW)));
  const spanRows = Math.min(p.rows, Math.max(1, Math.round(targetMm / physH)));
  const diameter = Math.min(spanCols * p.panelResX, spanRows * p.panelResY, width / 2, height / 2);
  const radius = Math.max(4, diameter / 2 - lineWidth / 2);
  const inset = radius + lineWidth / 2;

  const all: Array<readonly [number, number]> = [
    [inset, inset],
    [width - inset, inset],
    [inset, height - inset],
    [width - inset, height - inset],
  ];
  const seen = new Set<string>();
  const centers = all.filter(([cx, cy]) => {
    const key = `${Math.round(cx)},${Math.round(cy)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return { radius, centers };
}

/** Largest font size <= `size` for which text measured at `size` fits `maxWidth`, never below `minSize`. */
export function fitFontSize(size: number, measuredWidth: number, maxWidth: number, minSize: number): number {
  if (measuredWidth <= maxWidth || !(measuredWidth > 0)) return size;
  return Math.max(minSize, Math.floor((size * maxWidth) / measuredWidth));
}

export interface CenterStack {
  nameFontSize: number;
  /** Vertical middle of the screen name. */
  nameY: number;
  /** The color bar block, or null when the bars are off. */
  bars: Box | null;
}

/**
 * Vertical layout of the center: the screen name stacked above the color bars when both are on,
 * and whichever is on, centered, when only one is. `nameFontSize` is the size after fitting the text width.
 */
export function getCenterStack(
  width: number,
  height: number,
  hasName: boolean,
  hasBars: boolean,
  nameFontSize: number,
): CenterStack {
  const minSide = Math.min(width, height);
  const barW = Math.min(width * 0.52, Math.max(width * 0.36, minSide * 0.92));
  let barH = Math.min(height * 0.22, barW * 0.28);
  let fontSize = nameFontSize;

  // Name and bars together must stay within 80% of the height
  const needed = fontSize * 0.9 + barH + 12;
  if (hasName && hasBars && needed > height * 0.8) {
    const ratio = (height * 0.8) / Math.max(1, needed);
    fontSize = Math.max(9, Math.floor(fontSize * ratio));
    barH = Math.max(16, Math.floor(barH * ratio));
  }

  let nameY = height / 2;
  let barsY = (height - barH) / 2;
  if (hasName && hasBars) {
    const gap = Math.max(4, Math.round(fontSize * 0.14));
    const stackTop = (height - (fontSize * 0.9 + gap + barH)) / 2;
    nameY = stackTop + fontSize * 0.45;
    barsY = stackTop + fontSize * 0.9 + gap;
  }
  return {
    nameFontSize: fontSize,
    nameY,
    bars: hasBars ? { x: width / 2 - barW / 2, y: barsY, w: barW, h: barH } : null,
  };
}

export interface ColorBarsLayout {
  /** Tier 1: eight color swatches. */
  swatches: Box;
  /** Tier 2: eleven grayscale steps. */
  gray: Box;
  /** Tier 3: luminance ramp (left half), near-black and near-white patches (right half). */
  ramp: Box;
  /** X where the right half of tier 3 starts, and where its near-white group starts. */
  midX: number;
  whiteX: number;
  showSwatchTags: boolean;
  showGrayTags: boolean;
  showPatchTags: boolean;
}

/** Splits the color bar block into its three tiers (about 46%, 27% and 27% of the height). */
export function getColorBarsLayout(box: Box): ColorBarsLayout | null {
  const { x, y, w, h } = box;
  if (!(w > 12) || !(h > 8)) return null;

  const h1 = Math.round(h * 0.46);
  const h2 = Math.round(h * 0.27);
  const y2 = y + h1;
  const y3 = y2 + h2;
  const h3 = Math.max(1, y + h - y3);
  const midX = x + w * 0.5;
  const whiteX = midX + (x + w - midX) * 0.5;
  const patchGroupW = whiteX - midX;

  return {
    swatches: { x, y, w, h: h1 },
    gray: { x, y: y2, w, h: h2 },
    ramp: { x, y: y3, w, h: h3 },
    midX,
    whiteX,
    showSwatchTags: h >= 56 && w >= 180,
    showGrayTags: h >= 68 && w >= 220,
    showPatchTags: h >= 78 && patchGroupW >= 90,
  };
}

/** Most height the default logo takes inside the maximum box of a logo. */
export function getDefaultLogoHeight(maxW: number, maxH: number): number {
  return Math.max(18, Math.min(maxH, maxW * 0.34));
}

/** Image size scaled to fit the maximum box, keeping the aspect ratio. */
export function fitImageBox(imageW: number, imageH: number, maxW: number, maxH: number): { w: number; h: number } {
  const scale = Math.min(maxW / imageW, maxH / imageH);
  return { w: imageW * scale, h: imageH * scale };
}

/** Largest size of a logo on a screen. */
export function getLogoLimits(width: number, height: number): { maxW: number; maxH: number } {
  const minSide = Math.min(width, height);
  return { maxW: Math.min(width * 0.24, minSide * 0.42), maxH: Math.min(height * 0.13, minSide * 0.18) };
}

/**
 * Where a custom logo goes: a watermark in the bottom-right corner, small enough to stay clear of the
 * center stack and of the resolution stamp in the bottom-left corner. `image`: its natural size.
 */
export function getLogoBox(width: number, height: number, image: { width: number; height: number }): Box {
  const minSide = Math.min(width, height);
  const pad = Math.max(getBorderWidth(width, height) * 3, Math.round(minSide * 0.032));
  const { maxW, maxH } = getLogoLimits(width, height);
  const size = fitImageBox(image.width, image.height, maxW, maxH);
  return { x: width - pad - size.w, y: height - pad - size.h, w: size.w, h: size.h };
}
