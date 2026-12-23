/**
 * The app icon, light version with its plate: the default logo of the patterns. Drawn with canvas calls and not
 * from an image, so it is sharp at every size and an export never has to wait for it.
 */
import type { Box } from './patternGeometry';

/** Natural size, in the units of the drawing below. The icon is placed like a custom logo of this size. */
export const ICON_SIZE = { width: 1024, height: 1024 };
/** A smaller icon is a blot, better none. */
const MIN_SIDE = 10;
/** Below this the glass details blur into noise; the drawing of the favicon reads better there. */
const SMALL_SIDE = 32;

const DISC_STOPS = [
  [0, '#ffa257'],
  [0.45, '#ff4a22'],
  [1, '#cc0d3d'],
] as const;
const FIELD_STOPS = [
  [0, '#ffeee3'],
  [1, '#f2ab95'],
] as const;
const GLOW_STOPS = [
  [0.494, 0.49],
  [0.595, 0.42],
  [0.646, 0.346],
  [0.696, 0.25],
  [0.747, 0.154],
  [0.798, 0.08],
  [0.848, 0.033],
  [0.899, 0.011],
  [1, 0],
].map(([at, alpha]) => [at!, `rgba(255, 90, 42, ${alpha})`] as const);
/** One rib of the glass, from its left edge to its right one. */
const GLASS_STOPS = [
  [0, 'rgba(122, 20, 32, 0.34)'],
  [0.012, 'rgba(122, 20, 32, 0.3)'],
  [0.016, 'rgba(255, 255, 255, 0.85)'],
  [0.045, 'rgba(255, 255, 255, 0.8)'],
  [0.075, 'rgba(255, 255, 255, 0.36)'],
  [0.15, 'rgba(255, 255, 255, 0.16)'],
  [0.6, 'rgba(255, 255, 255, 0)'],
  [1, 'rgba(122, 20, 32, 0.3)'],
] as const;
const RIM_STOPS = [
  [0, 'rgba(255, 255, 255, 1)'],
  [0.4, 'rgba(255, 255, 255, 0.2)'],
  [1, 'rgba(255, 255, 255, 0.45)'],
] as const;

/** The rounded square of the icon, with the continuous corners of macOS. */
function tracePlate(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(361, 0);
  ctx.lineTo(663, 0);
  ctx.bezierCurveTo(767, 0, 819, 0, 875, 18);
  ctx.bezierCurveTo(936, 40, 984, 88, 1006, 149);
  ctx.bezierCurveTo(1024, 205, 1024, 257, 1024, 361);
  ctx.lineTo(1024, 663);
  ctx.bezierCurveTo(1024, 767, 1024, 819, 1006, 875);
  ctx.bezierCurveTo(984, 936, 936, 984, 875, 1006);
  ctx.bezierCurveTo(819, 1024, 767, 1024, 663, 1024);
  ctx.lineTo(361, 1024);
  ctx.bezierCurveTo(257, 1024, 205, 1024, 149, 1006);
  ctx.bezierCurveTo(88, 984, 40, 936, 18, 875);
  ctx.bezierCurveTo(0, 819, 0, 767, 0, 663);
  ctx.lineTo(0, 361);
  ctx.bezierCurveTo(0, 257, 0, 205, 18, 149);
  ctx.bezierCurveTo(40, 88, 88, 40, 149, 18);
  ctx.bezierCurveTo(205, 0, 257, 0, 361, 0);
  ctx.closePath();
}

/** The slice between x0 and x1 of a circle around cx, cy: straight sides, round top and bottom. */
function traceSlice(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, x0: number, x1: number): void {
  const a0 = Math.acos((x0 - cx) / r);
  const a1 = Math.acos((x1 - cx) / r);
  ctx.beginPath();
  ctx.arc(cx, cy, r, -a0, -a1);
  ctx.arc(cx, cy, r, a1, a0);
  ctx.closePath();
}

function fillGradient(gradient: CanvasGradient, stops: ReadonlyArray<readonly [number, string]>): CanvasGradient {
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  return gradient;
}

/**
 * The four slices of the circle, each in its own rib of the glass and a step higher than the one before;
 * `small`: the same slice on the grid of the favicon.
 */
const SLICES = [
  { x0: 168, x1: 256, dy: 126, small: { x0: 2.5, x1: 4, dy: 2 } },
  { x0: 256, x1: 512, dy: 42, small: { x0: 4, x1: 8, dy: 1 } },
  { x0: 512, x1: 768, dy: -42, small: { x0: 8, x1: 12, dy: -1 } },
  { x0: 768, x1: 856, dy: -126, small: { x0: 12, x1: 13.5, dy: -2 } },
] as const;
const RIB = 256;

/** Draws everything on the filled plate, clipped to it. */
function drawGlass(ctx: CanvasRenderingContext2D): void {
  // Each gradient serves all four ribs: it moves with the transform
  const glow = fillGradient(ctx.createRadialGradient(512, 560, 0, 512, 560, 494), GLOW_STOPS);
  const disc = fillGradient(ctx.createLinearGradient(443, 168, 581, 856), DISC_STOPS);
  const glass = fillGradient(ctx.createLinearGradient(0, 0, RIB, 0), GLASS_STOPS);
  SLICES.forEach(({ x0, x1, dy }, i) => {
    ctx.save();
    ctx.translate(0, dy);
    ctx.fillStyle = glow;
    ctx.fillRect(i * RIB, -dy, RIB, 1024);
    ctx.fillStyle = disc;
    traceSlice(ctx, 512, 512, 344, x0, x1);
    ctx.fill();
    ctx.restore();
  });
  ctx.fillStyle = glass;
  for (let i = 0; i < SLICES.length; i++) {
    ctx.save();
    ctx.translate(i * RIB, 0);
    ctx.fillRect(0, 0, RIB, 1024);
    ctx.restore();
  }

  // Both edges are centered on the outline, so the clip leaves their inner halves
  tracePlate(ctx);
  ctx.strokeStyle = 'rgba(168, 67, 47, 0.45)';
  ctx.lineWidth = 18;
  ctx.stroke();
  ctx.strokeStyle = fillGradient(ctx.createLinearGradient(0, 0, 0, 1024), RIM_STOPS);
  ctx.lineWidth = 10;
  ctx.stroke();
}

/** The icon on a 16 unit grid as in `public/favicon.svg`; `castShadow` fills the plate and ends the shadow. */
function drawSmallIcon(ctx: CanvasRenderingContext2D, castShadow: () => void): void {
  ctx.fillStyle = '#cf7a64';
  ctx.beginPath();
  ctx.roundRect(0, 0, 16, 16, 3.7);
  ctx.fill();
  castShadow();
  ctx.fillStyle = fillGradient(ctx.createLinearGradient(4.8, 0, 9.6, 16), FIELD_STOPS);
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, 15, 15, 3.2);
  ctx.fill();
  const disc = fillGradient(ctx.createLinearGradient(6.9, 2.5, 9.1, 13.5), DISC_STOPS);
  SLICES.forEach(({ small: { x0, x1, dy } }) => {
    ctx.save();
    ctx.translate(0, dy);
    ctx.fillStyle = disc;
    traceSlice(ctx, 8, 8, 5.5, x0, x1);
    ctx.fill();
    ctx.restore();
  });
  ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
  for (const x of [4, 8, 12]) ctx.fillRect(x, 0.5, 1, 15);
}

/**
 * Draws the icon into a square box with the soft shadow of a custom logo. `shadowScale`: canvas shadows ignore
 * the transform, so a scaled drawing passes its scale; 0 draws no shadow.
 */
export function drawAppIcon(ctx: CanvasRenderingContext2D, box: Box, shadowScale = 1): void {
  if (!(box.h >= MIN_SIDE)) return;
  const small = box.h < SMALL_SIDE;
  const unit = small ? 16 : ICON_SIZE.width;

  ctx.save();
  ctx.translate(box.x, box.y);
  ctx.scale(box.w / unit, box.h / unit);
  if (shadowScale > 0) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(2, box.h * 0.06) * shadowScale;
  }
  // Only the plate casts the shadow, what lies on it must not cast one again
  const endShadow = () => {
    ctx.shadowColor = 'transparent';
  };
  if (small) {
    drawSmallIcon(ctx, endShadow);
  } else {
    tracePlate(ctx);
    ctx.fillStyle = fillGradient(ctx.createLinearGradient(307, 0, 614, 1024), FIELD_STOPS);
    ctx.fill();
    endShadow();
    ctx.clip();
    drawGlass(ctx);
  }
  ctx.restore();
}
