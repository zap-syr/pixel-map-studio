import type { PatternConfig } from '../types/pattern';
import { formatResolution, getTotalResolution } from './calc';
import { boldFont, contrastColor, drawColorBars, drawCustomLogo, resolveLogo } from './drawShared';
import type { LogoImage } from './logoImage';
import { drawMark } from './logoMark';
import {
  findLogoPanel,
  findNumberCorner,
  getCornerNumberPosition,
  getCornerNumberSize,
  getPanelMarkBox,
  getPanelNumberSize,
  shrinkClear,
  type NumberCorner,
  type PanelIndex,
} from './logoPanel';
import { panelKey } from './panels';
import {
  fitFontSize,
  getBorderWidth,
  getCalibrationLineWidth,
  getCenterStack,
  getCornerCircles,
  getLogoBox,
  type Box,
} from './patternGeometry';
import { CROSSHAIR_COLOR, DARK_CELL_COLOR, SCREEN_NAME_COLOR, THEMES } from './themes';

const BORDER_COLOR = '#ffffff';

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

/** `logoPanel`: the panel with the default logo, whose number moves to the corner. */
function drawCheckerboard(
  ctx: CanvasRenderingContext2D,
  p: PatternConfig,
  markRemoved: boolean,
  logoPanel: PlacedLogo | null,
): void {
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
  ctx.font = boldFont(getPanelNumberSize(p));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      if (isRemoved(row, col) || (row === logoPanel?.row && col === logoPanel.col)) continue;
      ctx.fillStyle = (row + col) % 2 === 0 ? labelOnMain : labelOnDark;
      ctx.fillText(`${row + 1},${col + 1}`, col * p.panelResX + p.panelResX / 2, row * p.panelResY + p.panelResY / 2);
    }
  }

  if (!logoPanel) return;
  const { x, y, align } = getCornerNumberPosition(p, logoPanel, logoPanel.corner);
  ctx.font = boldFont(getCornerNumberSize(p));
  ctx.textAlign = align;
  ctx.fillStyle = labelOnDark;
  ctx.fillText(`${logoPanel.row + 1},${logoPanel.col + 1}`, x, y);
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
  ctx.font = boldFont(base);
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
  ctx.font = boldFont(fontSize);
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
  ctx.font = boldFont(fontSize);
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

function measureText(ctx: CanvasRenderingContext2D, text: string, fontSize: number): number {
  ctx.save();
  ctx.font = boldFont(fontSize);
  const { width } = ctx.measureText(text);
  ctx.restore();
  return width;
}

/** Room kept for the offset label of the canvas mode, so the logo stays put in every kind of output. */
const WIDEST_OFFSET_LABEL = 'TL:00000,00000';

/** What the default logo must not touch: the name, the color bars and the two corner labels. */
function getTextBoxes(ctx: CanvasRenderingContext2D, p: PatternConfig, stamp = formatResolution(p)): Box[] {
  const { width, height } = getTotalResolution(p);
  const blocked: Box[] = [];

  const hasName = p.showScreenName && p.screenName.trim() !== '';
  const stack = getCenterStack(width, height, hasName, p.showColorBars, hasName ? fitNameFontSize(ctx, p.screenName, width, height) : 0);
  if (hasName) {
    const w = measureText(ctx, p.screenName, stack.nameFontSize);
    blocked.push({ x: (width - w) / 2, y: stack.nameY - stack.nameFontSize / 2, w, h: stack.nameFontSize });
  }
  if (stack.bars) blocked.push(stack.bars);

  const { fontSize, margin } = getCornerLabelMetrics(width, height);
  const labelH = margin + fontSize;
  const stampW = margin + measureText(ctx, stamp, fontSize);
  blocked.push({ x: 0, y: height - labelH, w: stampW, h: labelH });
  blocked.push({ x: 0, y: 0, w: margin + measureText(ctx, WIDEST_OFFSET_LABEL, fontSize), h: labelH });

  return blocked;
}

/** The panel with the default logo, the corner of its number and the box of the mark. */
type PlacedLogo = PanelIndex & { corner: NumberCorner; mark: Box };

function placeDefaultLogo(
  ctx: CanvasRenderingContext2D,
  p: PatternConfig,
  { logoPlaceFrom, resolutionStamp }: DrawPatternOptions,
): PlacedLogo | null {
  const from = logoPlaceFrom ?? p;
  const { width, height } = getTotalResolution(from);
  const panel = findLogoPanel(from, getTextBoxes(ctx, from), getCornerCircles(from, width, height));
  if (!panel) return null;
  const { row, col, small, corner } = panel;
  const mark = getPanelMarkBox(p, panel, small);
  if (!logoPlaceFrom) return { row, col, corner, mark };

  // The preview draws the texts at another share of the panel: give way to them, or leave the logo out
  const texts = getTextBoxes(ctx, p, resolutionStamp);
  const shrunk = shrinkClear(mark, texts);
  const clearCorner = shrunk && findNumberCorner(p, panel, texts, shrunk, corner);
  return shrunk && clearCorner ? { row, col, corner: clearCorner, mark: shrunk } : null;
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
  /**
   * The screen whose real geometry picks the panel of the default logo. For the generator preview, which draws
   * with other cell proportions and must still show the logo where the export has it.
   */
  logoPlaceFrom?: PatternConfig;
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

  const logo = resolveLogo(p, options.logoImage);
  const logoPanel = logo === 'default' ? placeDefaultLogo(ctx, p, options) : null;

  drawCheckerboard(ctx, p, options.markRemovedPanels ?? false, logoPanel);
  drawCalibration(ctx, p, width, height);
  drawBorder(ctx, width, height);

  // Center stack: screen name above the color bars (each can be off)
  const hasName = p.showScreenName && p.screenName.trim() !== '';
  if (hasName || p.showColorBars) {
    const stack = getCenterStack(width, height, hasName, p.showColorBars, hasName ? fitNameFontSize(ctx, p.screenName, width, height) : 0);
    if (hasName) drawScreenName(ctx, p.screenName, p.colorTheme, width / 2, stack.nameY, stack.nameFontSize);
    if (stack.bars) drawColorBars(ctx, stack.bars);
  }

  if (logoPanel) drawMark(ctx, logoPanel.mark);
  else if (logo && logo !== 'default') {
    drawCustomLogo(ctx, logo, getLogoBox(width, height, { width: logo.naturalWidth, height: logo.naturalHeight }));
  }

  const { fontSize, margin } = getCornerLabelMetrics(width, height);
  if (options.offsetLabel) {
    drawCornerLabel(ctx, options.offsetLabel, margin, margin, 'left', 'top', fontSize);
  }
  drawCornerLabel(ctx, options.resolutionStamp ?? formatResolution(p), margin, height - margin, 'left', 'bottom', fontSize);

  ctx.restore();
}
