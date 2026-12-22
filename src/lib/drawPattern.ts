import type { PatternConfig } from '../types/pattern';
import { formatResolution, getTotalResolution } from './calc';
import { getPatternLogoImage, isPatternLogoLoading, type LogoImage } from './logoImage';
import { panelKey } from './panels';
import {
  fitFontSize,
  getBorderWidth,
  getCalibrationLineWidth,
  getCenterStack,
  getColorBarsLayout,
  getCornerCircles,
  getLogoBox,
  type Box,
  type ColorBarsLayout,
} from './patternGeometry';
import { CROSSHAIR_COLOR, DARK_CELL_COLOR, SCREEN_NAME_COLOR, THEMES } from './themes';

// Fixed font stack (no web font): exported images must not depend on whether a font has loaded
const FONT_FAMILY = 'Arial, Helvetica, sans-serif';
const BORDER_COLOR = '#ffffff';

/** Black or white text color depending on background brightness (#rrggbb). */
function contrastColor(hex: string): string {
  const channel = (start: number): number => {
    const c = parseInt(hex.slice(start, start + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  // Contrast vs white: 1.05 / (L + 0.05), vs black: (L + 0.05) / 0.05
  return (luminance + 0.05) / 0.05 > 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff';
}

/** Hue (0-360) of a #rrggbb color, or null for neutral colors such as white. */
function getHue(hex: string): number | null {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta <= 0.12) return null;
  let hue: number;
  if (max === r) hue = ((g - b) / delta + 6) % 6;
  else if (max === g) hue = (b - r) / delta + 2;
  else hue = (r - g) / delta + 4;
  return hue * 60;
}

/**
 * Frame colors of the panels, one for each kind of cell so they differ at every shared edge:
 * - on themed panels: the complementary hue (bright and saturated, stands out on the theme color)
 * - on dark panels: a light tint of the theme hue (glows on the dark background)
 * Neutral themes (white) fall back to azure and amber.
 */
export function getPanelBorderColors(mainHex: string): { onMain: string; onDark: string } {
  const hue = getHue(mainHex);
  const complement = hue === null ? 210 : (hue + 180) % 360;
  const tint = hue === null ? 40 : hue;
  return {
    onMain: `hsl(${Math.round(complement)}, 90%, 55%)`,
    onDark: `hsl(${Math.round(tint)}, 95%, 72%)`,
  };
}

/** Dark hatched hole drawn in the generator preview in place of a removed panel. */
function drawRemovedMarker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#0d0d0f';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(152, 152, 161, 0.35)';
  ctx.lineWidth = Math.max(1, Math.min(w, h) * 0.02);
  const gap = Math.max(6, Math.min(w, h) / 6);
  ctx.beginPath();
  for (let d = -h; d < w; d += gap) {
    ctx.moveTo(x + d, y + h);
    ctx.lineTo(x + d + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawCheckerboard(ctx: CanvasRenderingContext2D, p: PatternConfig, markRemoved: boolean): void {
  const removed = new Set(p.removedPanels);
  const mainColor = THEMES[p.colorTheme].main;
  const isRemoved = (row: number, col: number): boolean => removed.has(panelKey(row + 1, col + 1));

  // Pass 1: cell colors. Removed panels are left undrawn rather than cleared, so whatever lies
  // below shows through (other screens in a canvas layout); the preview marks them with a hatched hole
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const x = col * p.panelResX;
      const y = row * p.panelResY;
      if (isRemoved(row, col)) {
        if (markRemoved) drawRemovedMarker(ctx, x, y, p.panelResX, p.panelResY);
        continue;
      }
      ctx.fillStyle = (row + col) % 2 === 0 ? mainColor : DARK_CELL_COLOR;
      ctx.fillRect(x, y, p.panelResX, p.panelResY);
    }
  }

  // Pass 2: a thin frame inside every panel, colored differently on themed and on dark panels
  const frameColors = getPanelBorderColors(mainColor);
  // 1 px on small panels, 2 px on larger ones
  const frame = Math.min(2, Math.max(1, Math.round(Math.min(p.panelResX, p.panelResY) / 100)));
  ctx.lineWidth = frame;
  ctx.lineJoin = 'miter';
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      if (isRemoved(row, col)) continue;
      ctx.strokeStyle = (row + col) % 2 === 0 ? frameColors.onMain : frameColors.onDark;
      ctx.strokeRect(
        col * p.panelResX + frame / 2,
        row * p.panelResY + frame / 2,
        p.panelResX - frame,
        p.panelResY - frame,
      );
    }
  }

  if (!p.showPanelNumbers) return;

  // Pass 3: panel coordinates on top of the frames
  const labelOnMain = contrastColor(mainColor);
  const labelOnDark = contrastColor(DARK_CELL_COLOR);
  const fontSize = Math.max(8, Math.round(Math.min(p.panelResX, p.panelResY) * 0.18));
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      if (isRemoved(row, col)) continue;
      ctx.fillStyle = (row + col) % 2 === 0 ? labelOnMain : labelOnDark;
      ctx.fillText(`${row + 1},${col + 1}`, col * p.panelResX + p.panelResX / 2, row * p.panelResY + p.panelResY / 2);
    }
  }
}

function drawCalibration(ctx: CanvasRenderingContext2D, p: PatternConfig, width: number, height: number): void {
  const minSide = Math.min(width, height);
  const lineWidth = getCalibrationLineWidth(width, height);

  ctx.strokeStyle = CROSSHAIR_COLOR;
  ctx.lineWidth = lineWidth;

  if (p.showDiagonals) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(width, height);
    ctx.moveTo(width, 0);
    ctx.lineTo(0, height);
    ctx.stroke();
  }

  // Center circle inscribed in the canvas
  if (p.showCenterCircle) {
    ctx.beginPath();
    ctx.arc(width / 2, height / 2, Math.max(4, minSide / 2 - lineWidth), 0, Math.PI * 2);
    ctx.stroke();
  }

  if (p.showCornerCircles) {
    const { radius, centers } = getCornerCircles(p, width, height);
    for (const [cx, cy] of centers) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

/** White frame along the outer edge of the picture, drawn inside the canvas so it is never clipped. */
function drawBorder(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const lineWidth = getBorderWidth(width, height);
  ctx.strokeStyle = BORDER_COLOR;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(lineWidth / 2, lineWidth / 2, width - lineWidth, height - lineWidth);
}

/** Font size of the screen name: derived from the height, shrunk until the text fits the width. */
function fitNameFontSize(ctx: CanvasRenderingContext2D, name: string, width: number, height: number): number {
  const base = Math.max(12, Math.round(height * 0.13));
  ctx.save();
  ctx.font = `bold ${base}px ${FONT_FAMILY}`;
  const measured = ctx.measureText(name).width;
  ctx.restore();
  return fitFontSize(base, measured, width * 0.76, 10);
}

/** Gold name with a layered drop shadow and a thin hairline edge (no heavy outline). */
function drawScreenName(
  ctx: CanvasRenderingContext2D,
  name: string,
  theme: PatternConfig['colorTheme'],
  cx: number,
  cy: number,
  fontSize: number,
): void {
  const bright = theme === 'yellow' || theme === 'white';
  ctx.save();
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Wide soft shadow under a hairline edge
  ctx.shadowColor = bright ? 'rgba(0, 0, 0, 0.92)' : 'rgba(0, 0, 0, 0.82)';
  ctx.shadowOffsetX = Math.max(1, Math.round(fontSize * 0.03));
  ctx.shadowOffsetY = Math.max(2, Math.round(fontSize * 0.055));
  ctx.shadowBlur = Math.max(3, Math.round(fontSize * (bright ? 0.16 : 0.12)));
  ctx.lineWidth = Math.max(1, fontSize * (bright ? 0.044 : 0.038));
  ctx.strokeStyle = bright ? 'rgba(0, 0, 0, 0.85)' : 'rgba(0, 0, 0, 0.72)';
  ctx.strokeText(name, cx, cy);

  // Tight contact shadow under the fill
  ctx.shadowColor = bright ? 'rgba(0, 0, 0, 0.72)' : 'rgba(0, 0, 0, 0.48)';
  ctx.shadowOffsetX = Math.max(1, Math.round(fontSize * 0.015));
  ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.028));
  ctx.shadowBlur = Math.max(1, Math.round(fontSize * 0.04));
  ctx.fillStyle = SCREEN_NAME_COLOR;
  ctx.fillText(name, cx, cy);
  ctx.restore();
}

/** Luminance ramp, near-black and near-white patches of the third tier. */
function drawRampTier(ctx: CanvasRenderingContext2D, layout: ColorBarsLayout, totalH: number): void {
  const { x, y, w, h: h3 } = layout.ramp;
  const { midX, whiteX } = layout;

  // Left half: continuous 0-100% gradient with a center tick
  const ramp = ctx.createLinearGradient(x, 0, midX, 0);
  ramp.addColorStop(0, '#000000');
  ramp.addColorStop(1, '#ffffff');
  ctx.fillStyle = ramp;
  ctx.fillRect(x, y, midX - x + 0.5, h3);

  const tickW = Math.max(1, Math.round(totalH * 0.006));
  const tickX = Math.round(x + (midX - x) * 0.5);
  const tickH = Math.max(3, Math.round(h3 * 0.22));
  ctx.fillStyle = 'rgba(11, 11, 14, 0.72)';
  ctx.fillRect(tickX - tickW * 0.5, y, tickW, tickH);
  ctx.fillRect(tickX - tickW * 0.5, y + h3 - tickH, tickW, tickH);

  // Right half: near-black shadow detail, then near-white highlight clipping
  const drawGroup = (colors: readonly string[], from: number, to: number): void => {
    const step = (to - from) / colors.length;
    colors.forEach((color, i) => {
      const gx = from + i * step;
      ctx.fillStyle = color;
      ctx.fillRect(gx, y, (i === colors.length - 1 ? to - gx : step) + (i < colors.length - 1 ? 0.5 : 0), h3);
    });
  };
  drawGroup(['#000000', '#050505', '#0a0a0a', '#101010'], midX, whiteX);
  drawGroup(['#f0f0f0', '#f5f5f5', '#fafafa', '#ffffff'], whiteX, x + w);

  if (layout.showPatchTags) {
    const font = Math.max(7, Math.round(h3 * 0.22));
    const pad = Math.max(3, Math.round(font * 0.45));
    ctx.save();
    ctx.font = `bold ${font}px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    if (ctx.measureText('WHT 94-100%').width <= x + w - whiteX - pad * 2) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
      ctx.fillText('BLK 0-6%', midX + pad, y + h3 - pad);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
      ctx.fillText('WHT 94-100%', whiteX + pad, y + h3 - pad);
    }
    ctx.restore();
  }
}

const SWATCHES: ReadonlyArray<{ color: string; tag: string }> = [
  { color: '#ffffff', tag: 'W' },
  { color: '#ff0000', tag: 'R' },
  { color: '#00ff00', tag: 'G' },
  { color: '#0000ff', tag: 'B' },
  { color: '#00ffff', tag: 'C' },
  { color: '#ff00ff', tag: 'M' },
  { color: '#ffff00', tag: 'Y' },
  { color: '#808080', tag: '50%' },
];

/**
 * Broadcast style color bars (SMPTE RP 219 inspired): eight color swatches, an 11-step gray wedge,
 * and a luminance ramp with near-black / near-white patches (a PLUGE-like strip).
 */
function drawColorBars(ctx: CanvasRenderingContext2D, box: Box): void {
  const layout = getColorBarsLayout(box);
  if (!layout) return;
  const { x, y, w, h } = box;
  ctx.save();

  // Soft drop shadow directly behind the flush tiers (no dark bezel or outline)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = Math.max(2, Math.round(h * 0.02));
  ctx.shadowBlur = Math.max(4, Math.round(h * 0.06));
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  ctx.restore();

  // Tier 1: 100% white, R, G, B, C, M, Y and 50% gray
  const t1 = layout.swatches;
  const swW = w / SWATCHES.length;
  const tagFont = Math.max(7, Math.round(Math.min(t1.h * 0.18, swW * 0.24)));
  const tagPad = Math.max(2, Math.round(tagFont * 0.35));
  SWATCHES.forEach((swatch, i) => {
    const sx = x + i * swW;
    const last = i === SWATCHES.length - 1;
    ctx.fillStyle = swatch.color;
    ctx.fillRect(sx, t1.y, (last ? x + w - sx : swW) + (last ? 0 : 0.5), t1.h + 0.5);
    if (layout.showSwatchTags) {
      ctx.save();
      ctx.font = `bold ${tagFont}px ${FONT_FAMILY}`;
      ctx.fillStyle = contrastColor(swatch.color);
      ctx.globalAlpha = 0.75;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(swatch.tag, sx + tagPad, t1.y + t1.h - tagPad);
      ctx.restore();
    }
  });

  // Tier 2: 0% to 100% in 10% steps
  const t2 = layout.gray;
  const stepW = w / 11;
  const gFont = Math.max(7, Math.round(Math.min(t2.h * 0.24, stepW * 0.32)));
  const gPad = Math.max(2, Math.round(gFont * 0.3));
  for (let i = 0; i <= 10; i++) {
    const value = Math.round((i / 10) * 255);
    const gx = x + i * stepW;
    ctx.fillStyle = `rgb(${value}, ${value}, ${value})`;
    ctx.fillRect(gx, t2.y, (i === 10 ? x + w - gx : stepW) + (i < 10 ? 0.5 : 0), t2.h + 0.5);
    if (layout.showGrayTags && (i === 0 || i === 5 || i === 10)) {
      ctx.save();
      ctx.font = `bold ${gFont}px ${FONT_FAMILY}`;
      ctx.fillStyle = i >= 5 ? '#000000' : '#ffffff';
      ctx.globalAlpha = 0.68;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(i * 10), gx + stepW / 2, t2.y + t2.h - gPad);
      ctx.restore();
    }
  }

  // Tier 3: ramp and near-black / near-white patches
  drawRampTier(ctx, layout, h);

  ctx.restore();
}

/** Logo watermark in the bottom-right corner: the custom image, or the default emblem. */
function drawLogo(
  ctx: CanvasRenderingContext2D,
  p: PatternConfig,
  width: number,
  height: number,
  logoImage: LogoImage | undefined,
): void {
  if (!p.showLogo) return;

  if (p.customLogoUrl) {
    const image = logoImage ?? getPatternLogoImage(p);
    if (image) {
      const box = getLogoBox(width, height, { width: image.naturalWidth, height: image.naturalHeight });
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.max(2, box.h * 0.06);
      ctx.drawImage(image, box.x, box.y, box.w, box.h);
      ctx.restore();
      return;
    }
    // Still decoding: draw nothing now, the caller redraws when the image is ready
    if (isPatternLogoLoading(p)) return;
  }
  drawDefaultLogo(ctx, getLogoBox(width, height, null));
}

/** Default placeholder: a small pixel grid mark and the app name in a rounded dark pill. */
function drawDefaultLogo(ctx: CanvasRenderingContext2D, box: Box): void {
  const { x, y, w, h } = box;
  const pad = h * 0.22;
  const iconSize = h - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(10, h * 0.22));
  ctx.fillStyle = 'rgba(13, 13, 15, 0.72)';
  ctx.fill();
  ctx.lineWidth = Math.max(1, h * 0.03);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.stroke();

  const ix = x + pad;
  const iy = y + pad;
  const cell = iconSize * 0.44;
  const gap = iconSize * 0.12;
  const cells: ReadonlyArray<readonly [number, number, string]> = [
    [0, 0, '#ededef'],
    [1, 0, '#3b82f6'],
    [0, 1, '#52525b'],
    [1, 1, '#9898a1'],
  ];
  for (const [col, row, color] of cells) {
    ctx.fillStyle = color;
    ctx.fillRect(ix + col * (cell + gap), iy + row * (cell + gap), cell, cell);
  }

  ctx.font = `bold ${Math.max(8, Math.round(h * 0.36))}px ${FONT_FAMILY}`;
  ctx.fillStyle = '#ededef';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('PIXELMAP', ix + iconSize + pad * 0.75, y + h / 2);
  ctx.restore();
}

/** Corner stamp: white text with a crisp layered dark drop shadow (no backing box). */
function drawCornerLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  baseline: CanvasTextBaseline,
  fontSize: number,
): void {
  ctx.save();
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';

  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowOffsetX = Math.max(1, Math.round(fontSize * 0.04));
  ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.06));
  ctx.shadowBlur = Math.max(3, Math.round(fontSize * 0.16));
  ctx.lineWidth = Math.max(1, fontSize * 0.06);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.68)';
  ctx.strokeText(text, x, y);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  ctx.shadowOffsetX = Math.max(1, Math.round(fontSize * 0.02));
  ctx.shadowOffsetY = Math.max(1, Math.round(fontSize * 0.03));
  ctx.shadowBlur = Math.max(1, Math.round(fontSize * 0.05));
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Font size and margin of the corner labels (TL offset, resolution stamp) for a screen of the given size. */
export function getCornerLabelMetrics(width: number, height: number): { fontSize: number; margin: number } {
  const fontSize = Math.max(12, Math.round(Math.min(width, height) * 0.03));
  return { fontSize, margin: Math.round(fontSize * 0.6) };
}

export interface DrawPatternOptions {
  /** Offset label such as "TL:1680,0", drawn in the top-left corner. Only used by the canvas mode. */
  offsetLabel?: string;
  /** Text of the resolution stamp; defaults to the resolution of the drawn pattern. */
  resolutionStamp?: string;
  /** Marks removed panels with a hatched hole (generator preview) instead of leaving them transparent. */
  markRemovedPanels?: boolean;
  /**
   * Decoded custom logo. Optional: by default the image is taken from the logo cache of `logoImage.ts`
   * (exports preload it with `preloadPatternLogos`, on-screen drawing redraws when it is ready).
   */
  logoImage?: LogoImage;
}

/**
 * Draws the pattern at native resolution (cols*panelResX) x (rows*panelResY).
 * The canvas size must be set by the caller. Nothing is cleared: the pattern is composited
 * over the existing content, so a canvas layout can stack screens.
 */
export function drawPattern(ctx: CanvasRenderingContext2D, p: PatternConfig, options: DrawPatternOptions = {}): void {
  const { width, height } = getTotalResolution(p);
  if (!(width > 0) || !(height > 0)) return;

  ctx.save();

  drawCheckerboard(ctx, p, options.markRemovedPanels ?? false);
  drawCalibration(ctx, p, width, height);
  drawBorder(ctx, width, height);

  // Center stack: screen name above the color bars (each can be off)
  const hasName = p.showScreenName && p.screenName.trim() !== '';
  if (hasName || p.showColorBars) {
    const stack = getCenterStack(width, height, hasName, p.showColorBars, hasName ? fitNameFontSize(ctx, p.screenName, width, height) : 0);
    if (hasName) drawScreenName(ctx, p.screenName, p.colorTheme, width / 2, stack.nameY, stack.nameFontSize);
    if (stack.bars) drawColorBars(ctx, stack.bars);
  }

  drawLogo(ctx, p, width, height, options.logoImage);

  const { fontSize, margin } = getCornerLabelMetrics(width, height);
  if (options.offsetLabel) {
    drawCornerLabel(ctx, options.offsetLabel, margin, margin, 'left', 'top', fontSize);
  }
  drawCornerLabel(ctx, options.resolutionStamp ?? formatResolution(p), margin, height - margin, 'left', 'bottom', fontSize);

  ctx.restore();
}
