/** The default logo of the patterns: the color mark of the app, four slices of a circle, without plate or text. */
import type { Box } from './patternGeometry';

// Geometry on a 64 unit grid: every slice is part of a circle of one radius, each one a step higher
const RADIUS = 24;
const CENTER_X = 32;
const SLICES = [
  { cy: 40.4, x0: 8, x1: 15.2 },
  { cy: 34.8, x0: 17.6, x1: 30.8 },
  { cy: 29.2, x0: 33.2, x1: 46.4 },
  { cy: 23.6, x0: 48.8, x1: 56 },
] as const;
/** Bounds of the four slices together. */
const BOUNDS = { x: 8, y: 5.23, w: 48, h: 53.54 };

export const MARK_VIEW_BOX = `${BOUNDS.x} ${BOUNDS.y} ${BOUNDS.w} ${BOUNDS.h}`;
/** Width of the mark as a share of its height. */
export const MARK_RATIO = BOUNDS.w / BOUNDS.h;

/** Color stops of the gradient that every slice has of its own. */
export const MARK_STOPS = [
  [0, '#ffa257'],
  [0.45, '#ff4a22'],
  [1, '#cc0d3d'],
] as const;

/** Angle of the upper point of a circle at `x`; the lower one is its negative. */
const angleAt = (x: number) => -Math.acos((x - CENTER_X) / RADIUS);

/** The gradient line and the SVG path of each slice, for the HTML copy of the mark. */
export const MARK_SLICES = SLICES.map(({ cy, x0, x1 }) => {
  const top = (x: number) => cy + RADIUS * Math.sin(angleAt(x));
  const bottom = (x: number) => cy - RADIUS * Math.sin(angleAt(x));
  const arc = `A${RADIUS} ${RADIUS} 0 0 1`;
  return {
    path: `M${x0} ${top(x0)}${arc} ${x1} ${top(x1)}L${x1} ${bottom(x1)}${arc} ${x0} ${bottom(x0)}Z`,
    gradient: { x1: 27.2, y1: cy - RADIUS, x2: 36.8, y2: cy + RADIUS },
  };
});

/** The mark as an SVG document, for the PDF, where it has to stay sharp at any paper size. */
export const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEW_BOX}">${MARK_SLICES.map(
  ({ path, gradient: { x1, y1, x2, y2 } }, i) =>
    `<linearGradient id="s${i}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">` +
    MARK_STOPS.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('') +
    `</linearGradient><path d="${path}" fill="url(#s${i})"/>`,
).join('')}</svg>`;

/** A box for the mark of height `h` around the middle cx, cy. */
export function getMarkBox(cx: number, cy: number, h: number): Box {
  const w = h * MARK_RATIO;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Draws the mark into a box of `getMarkBox`. `contour`: width of a white outline around it, px. */
export function drawMark(ctx: CanvasRenderingContext2D, box: Box, contour = 0): void {
  const k = box.h / BOUNDS.h;
  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(k, k);
  ctx.translate(-BOUNDS.x, -BOUNDS.y);

  const trace = ({ cy, x0, x1 }: (typeof SLICES)[number]) => {
    ctx.beginPath();
    ctx.arc(CENTER_X, cy, RADIUS, angleAt(x0), angleAt(x1));
    ctx.arc(CENTER_X, cy, RADIUS, -angleAt(x1), -angleAt(x0));
    ctx.closePath();
  };
  // All outlines first, so that none of them runs over a neighbor
  if (contour > 0) {
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = (contour * 2) / k;
    for (const slice of SLICES) {
      trace(slice);
      ctx.stroke();
    }
  }
  SLICES.forEach((slice, i) => {
    const line = MARK_SLICES[i]!.gradient;
    const gradient = ctx.createLinearGradient(line.x1, line.y1, line.x2, line.y2);
    for (const [at, color] of MARK_STOPS) gradient.addColorStop(at, color);
    ctx.fillStyle = gradient;
    trace(slice);
    ctx.fill();
  });
  ctx.restore();
}
