/** Draws the brackets around the picture on the Surfaces stage, in screen px (see surfaceStage.ts). */
import type { Size } from '../types/canvas';
import type { Bracket, SurfaceOverlay } from './surfaceStage';

export const STAGE_FONT_FAMILY = '"Inter Variable", "Segoe UI", system-ui, sans-serif';
export const STAGE_FONT = `500 12px ${STAGE_FONT_FAMILY}`;

export interface StageColors {
  background: string;
  text: string;
  warning: string;
}

/** Distance between the diagonal lines of the spill hatching. */
const HATCH_GAP = 10;

/** Dims and hatches the light that falls outside the surface. */
function drawSpill(ctx: CanvasRenderingContext2D, { image, surface }: SurfaceOverlay, size: Size, colors: StageColors): void {
  // Only the visible part: a zoomed image is far larger than the stage
  const left = Math.max(0, image.x);
  const top = Math.max(0, image.y);
  const right = Math.min(size.width, image.x + image.width);
  const bottom = Math.min(size.height, image.y + image.height);
  if (right <= left || bottom <= top) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.rect(surface.x, surface.y, surface.width, surface.height);
  ctx.clip('evenodd');
  ctx.globalAlpha = 0.66;
  ctx.fillStyle = colors.background;
  ctx.fillRect(left, top, right - left, bottom - top);
  ctx.beginPath();
  const span = bottom - top;
  // Counted from the image, so the lines do not crawl while panning
  const first = image.x + Math.floor((left - span - image.x) / HATCH_GAP) * HATCH_GAP;
  for (let d = first; d < right; d += HATCH_GAP) {
    ctx.moveTo(d, bottom);
    ctx.lineTo(d + span, top);
  }
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = colors.warning;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** A horizontal dimension line from x1 to x2 with its text. */
function drawDimension(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  { color, label }: Bracket,
  colors: StageColors,
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.moveTo(x1, y - 5);
  ctx.lineTo(x1, y + 5);
  ctx.moveTo(x2, y - 5);
  ctx.lineTo(x2, y + 5);
  ctx.stroke();
  if (!label) return;
  const middle = (x1 + x2) / 2;
  const width = ctx.measureText(label.text).width;
  const textY = label.inline ? y : y + 15;
  ctx.fillStyle = colors.background;
  ctx.fillRect(middle - width / 2 - 6, textY - 8, width + 12, 16);
  ctx.fillStyle = colors.text;
  ctx.fillText(label.text, middle, textY + 0.5);
}

export function drawSurfaceOverlay(
  ctx: CanvasRenderingContext2D,
  overlay: SurfaceOverlay,
  size: Size,
  colors: StageColors,
): void {
  const { surface, spill, guides, brackets } = overlay;
  if (spill) drawSpill(ctx, overlay, size, colors);

  // The outline of the surface, dark around it so it shows on every pattern color
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = 5;
  ctx.strokeRect(surface.x, surface.y, surface.width, surface.height);
  ctx.strokeStyle = colors.text;
  ctx.lineWidth = 2;
  ctx.strokeRect(surface.x, surface.y, surface.width, surface.height);

  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  for (const { x, from, to, color } of guides) {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, from);
    ctx.lineTo(x, to);
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = STAGE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const bracket of brackets) {
    if (bracket.axis === 'x') {
      drawDimension(ctx, bracket.from, bracket.to, bracket.at, bracket, colors);
      continue;
    }
    // The same line turned by 90 degrees, read from bottom to top
    ctx.save();
    ctx.translate(bracket.at, 0);
    ctx.rotate(-Math.PI / 2);
    drawDimension(ctx, -bracket.to, -bracket.from, 0, bracket, colors);
    ctx.restore();
  }
}
