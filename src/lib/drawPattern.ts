import type { PatternConfig } from '../types/pattern';
import { formatResolution, getTotalResolution } from './calc';
import { panelKey } from './panels';
import { CROSSHAIR_COLOR, DARK_CELL_COLOR, SCREEN_NAME_COLOR, THEMES } from './themes';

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

/** Dark hatched hole drawn in the generator preview in place of a removed panel. */
function drawRemovedMarker(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#0b0f14';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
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
  const labelOnMain = contrastColor(mainColor);
  const labelOnDark = contrastColor(DARK_CELL_COLOR);
  const fontSize = Math.max(8, Math.round(Math.min(p.panelResX, p.panelResY) * 0.18));

  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let row = 0; row < p.rows; row++) {
    for (let col = 0; col < p.cols; col++) {
      const isMain = (row + col) % 2 === 0;
      const x = col * p.panelResX;
      const y = row * p.panelResY;

      if (removed.has(panelKey(row + 1, col + 1))) {
        // Removed panels stay transparent in the output; the preview marks them with a hatched hole
        ctx.clearRect(x, y, p.panelResX, p.panelResY);
        if (markRemoved) drawRemovedMarker(ctx, x, y, p.panelResX, p.panelResY);
        continue;
      }

      ctx.fillStyle = isMain ? mainColor : DARK_CELL_COLOR;
      ctx.fillRect(x, y, p.panelResX, p.panelResY);

      ctx.fillStyle = isMain ? labelOnMain : labelOnDark;
      ctx.fillText(`${row + 1},${col + 1}`, x + p.panelResX / 2, y + p.panelResY / 2);
    }
  }
}

function drawCalibration(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const minSide = Math.min(width, height);
  const lineWidth = Math.max(2, Math.round(minSide / 500));

  ctx.strokeStyle = CROSSHAIR_COLOR;
  ctx.lineWidth = lineWidth;

  // Diagonals
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, height);
  ctx.moveTo(width, 0);
  ctx.lineTo(0, height);
  ctx.stroke();

  // Center circle inscribed in the canvas
  ctx.beginPath();
  ctx.arc(width / 2, height / 2, minSide / 2 - lineWidth, 0, Math.PI * 2);
  ctx.stroke();

  // Small circles in the corners
  const r = minSide / 8;
  const inset = r + lineWidth;
  const corners: ReadonlyArray<readonly [number, number]> = [
    [inset, inset],
    [width - inset, inset],
    [inset, height - inset],
    [width - inset, height - inset],
  ];
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** White frame along the outer edge of the picture, drawn inside the canvas so it is never clipped. */
function drawBorder(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const lineWidth = Math.max(2, Math.round(Math.min(width, height) / 400));
  ctx.strokeStyle = BORDER_COLOR;
  ctx.lineWidth = lineWidth;
  ctx.strokeRect(lineWidth / 2, lineWidth / 2, width - lineWidth, height - lineWidth);
}

function drawScreenName(ctx: CanvasRenderingContext2D, name: string, width: number, height: number): void {
  if (!name) return;

  // Size derived from height, but limited by text width
  let fontSize = Math.max(12, Math.round(height * 0.14));
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  const textWidth = ctx.measureText(name).width;
  const maxWidth = width * 0.7;
  if (textWidth > maxWidth) {
    fontSize = Math.max(8, Math.floor((fontSize * maxWidth) / textWidth));
  }

  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  const cx = width / 2;
  const cy = height / 2;

  // Volumetric shadow + dark outline
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = fontSize * 0.15;
  ctx.shadowOffsetX = fontSize * 0.06;
  ctx.shadowOffsetY = fontSize * 0.06;
  ctx.lineWidth = Math.max(2, fontSize * 0.14);
  ctx.strokeStyle = '#000000';
  ctx.strokeText(name, cx, cy);
  ctx.restore();

  ctx.fillStyle = SCREEN_NAME_COLOR;
  ctx.fillText(name, cx, cy);
}

function drawCornerLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign,
  baseline: CanvasTextBaseline,
  fontSize: number,
): void {
  ctx.font = `bold ${fontSize}px ${FONT_FAMILY}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, fontSize * 0.2);
  ctx.strokeStyle = '#000000';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x, y);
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
}

/**
 * Draws the pattern at native resolution (cols*panelResX) x (rows*panelResY).
 * The canvas size must be set by the caller.
 */
export function drawPattern(ctx: CanvasRenderingContext2D, p: PatternConfig, options: DrawPatternOptions = {}): void {
  const { width, height } = getTotalResolution(p);
  if (!(width > 0) || !(height > 0)) return;

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  drawCheckerboard(ctx, p, options.markRemovedPanels ?? false);
  drawCalibration(ctx, width, height);
  drawBorder(ctx, width, height);
  drawScreenName(ctx, p.screenName, width, height);

  const { fontSize, margin } = getCornerLabelMetrics(width, height);
  if (options.offsetLabel) {
    drawCornerLabel(ctx, options.offsetLabel, margin, margin, 'left', 'top', fontSize);
  }
  drawCornerLabel(ctx, options.resolutionStamp ?? formatResolution(p), margin, height - margin, 'left', 'bottom', fontSize);

  ctx.restore();
}
