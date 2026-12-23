/**
 * Draws the projection test pattern. Everything is placed in px of the whole image; a crop and a scale map it
 * to the target, so the same code serves the exports (scale 1) and smaller previews.
 */
import type { Rect } from '../types/canvas';
import type { SurfaceConfig } from '../types/surface';
import { boldFont, drawColorBars, drawCustomLogo, resolveLogo } from './drawShared';
import type { LogoImage } from './logoImage';
import { drawMark } from './logoMark';
import { blendRamp, getProjectorColor, type ProjectorCrop, type SurfaceMetrics } from './projection';
import {
  getCellPx,
  getCenterLayout,
  getCrossColor,
  getGridAxes,
  getGridLineWidth,
  getInnerBox,
  getLabelObstacles,
  getLineWidth,
  getOverlapZones,
  getProjectionLogoBox,
  getProjectionMarkPlace,
  getProjectorLabels,
  getRampStops,
  getScaleLayout,
  getSeamZones,
  INFO_EDGE,
  isMajorLine,
  projectorsDiffer,
  TEXT_EDGE,
  type CenterLayout,
  type Line,
  type Measure,
  type PlacedText,
  type ScaleLayout,
} from './projectionLayout';
import { CROSSHAIR_COLOR, DARK_CELL_COLOR, SCREEN_NAME_COLOR, THEMES } from './themes';

export interface DrawProjectionOptions {
  /** Size of the drawing relative to the native resolution. */
  scale?: number;
  /** Decoded custom logo; by default it comes from the logo cache, like in `drawPattern`. */
  logoImage?: LogoImage;
  /** Offscreen canvases for cross-fades; replaced in tests. */
  createLayer?: (width: number, height: number) => HTMLCanvasElement;
}

export function createLayerCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function getContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D is not available');
  return ctx;
}

/** Frees the pixel memory at once instead of waiting for the garbage collector. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Maps the image to a target whose top-left corner shows `origin` of the image. */
export function setImageTransform(ctx: CanvasRenderingContext2D, scale: number, origin: { x: number; y: number }): void {
  ctx.setTransform(scale, 0, 0, scale, -origin.x * scale, -origin.y * scale);
}

function strokeLines(ctx: CanvasRenderingContext2D, lines: readonly Line[]): void {
  for (const { x1, y1, x2, y2 } of lines) {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
}

/** Background, checkerboard and grid lines of one color inside `area`. */
function drawGrid(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  area: Rect,
  color: string,
): void {
  const axes = getGridAxes(s.origin, metrics.surface);
  const cell = getCellPx(s, metrics);
  const c0 = Math.floor((area.x - axes.x) / cell);
  const c1 = Math.ceil((area.x + area.width - axes.x) / cell);
  const r0 = Math.floor((area.y - axes.y) / cell);
  const r1 = Math.ceil((area.y + area.height - axes.y) / cell);

  ctx.fillStyle = s.showCheckerboard ? DARK_CELL_COLOR : '#000000';
  ctx.fillRect(area.x, area.y, area.width, area.height);
  if (s.showCheckerboard) {
    // One path for all squares: a large image has too many to fill one by one
    ctx.beginPath();
    for (let row = r0; row < r1; row++) {
      for (let col = c0 + (Math.abs(row + c0) % 2); col < c1; col += 2) {
        ctx.rect(axes.x + col * cell, axes.y + row * cell, cell, cell);
      }
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  // White between squares, else in the color of the pattern
  for (const major of [false, true]) {
    if (!s.showVerticalLines && !s.showHorizontalLines) break;
    ctx.beginPath();
    if (s.showVerticalLines) {
      for (let at = c0; at <= c1; at++) {
        if (isMajorLine(at) !== major) continue;
        ctx.moveTo(axes.x + at * cell, area.y);
        ctx.lineTo(axes.x + at * cell, area.y + area.height);
      }
    }
    if (s.showHorizontalLines) {
      for (let at = r0; at <= r1; at++) {
        if (isMajorLine(at) !== major) continue;
        ctx.moveTo(area.x, axes.y + at * cell);
        ctx.lineTo(area.x + area.width, axes.y + at * cell);
      }
    }
    ctx.globalAlpha = major ? 1 : s.showCheckerboard ? 0.55 : 0.7;
    ctx.strokeStyle = s.showCheckerboard ? `rgba(255, 255, 255, ${major ? 0.8 : 0.7})` : color;
    ctx.lineWidth = getGridLineWidth(metrics, major);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

/** Hatching and an outline on the parts that two projectors share. */
function drawOverlapZones(ctx: CanvasRenderingContext2D, metrics: SurfaceMetrics, zones: readonly Rect[]): void {
  const line = getLineWidth(metrics);
  const crop = metrics.crops[0] ?? metrics;
  const gap = Math.min(crop.width, crop.height) / 22;
  for (const { x, y, width, height } of zones) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.beginPath();
    // Counted from the origin of the image, so the hatching of neighbors meets
    for (let d = Math.floor((x - y - height) / gap) * gap; d < x + width - y; d += gap) {
      ctx.moveTo(d + y, y);
      ctx.lineTo(d + y + height, y + height);
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
    ctx.lineWidth = line;
    ctx.stroke();
    ctx.restore();
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = line * 1.5;
  for (const { x, y, width, height } of zones) ctx.strokeRect(x, y, width, height);
}

/** Diagonals and the center circle of one projector image. */
function drawProjectorGuides(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  crop: ProjectorCrop,
): void {
  const line = getLineWidth(metrics);
  const { x, y, width, height } = crop;
  ctx.strokeStyle = CROSSHAIR_COLOR;
  ctx.lineWidth = line;
  if (s.showDiagonals) {
    ctx.beginPath();
    strokeLines(ctx, [
      { x1: x, y1: y, x2: x + width, y2: y + height },
      { x1: x + width, y1: y, x2: x, y2: y + height },
    ]);
    ctx.stroke();
  }
  if (s.showCenterCircle) {
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height / 2, Math.max(1, Math.min(width, height) / 2 - line), 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** White frame just inside `area`. */
function drawBorder(ctx: CanvasRenderingContext2D, metrics: SurfaceMetrics, area: Rect): void {
  const line = getLineWidth(metrics);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = line * 1.5;
  ctx.strokeRect(area.x + line * 0.75, area.y + line * 0.75, area.width - line * 1.5, area.height - line * 1.5);
}

/** Text with a dark outline and a soft shadow. `edge`: outline width as a share of the size. */
function drawOutlinedText(
  ctx: CanvasRenderingContext2D,
  { text, x, y, size }: PlacedText,
  color: string,
  scale: number,
  edge = TEXT_EDGE,
): void {
  if (!size) return;
  ctx.save();
  ctx.font = boldFont(size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  // Shadows ignore the transform of the context, so they are scaled by hand
  ctx.shadowOffsetY = size * 0.05 * scale;
  ctx.shadowBlur = size * Math.max(0.14, edge) * scale;
  ctx.lineWidth = Math.max(1, size * edge);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
  ctx.strokeText(text, x, y);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** A thick cross from edge to edge with a small target on the exact middle of the surface. */
function drawCross(
  ctx: CanvasRenderingContext2D,
  cross: NonNullable<CenterLayout['cross']>,
  line: number,
  color: string,
): void {
  for (const [stroke, width] of [
    ['rgba(0, 0, 0, 0.9)', line * 5],
    [color, line * 3],
  ] as const) {
    ctx.beginPath();
    strokeLines(ctx, cross.lines);
    ctx.moveTo(cross.x + cross.ring, cross.y);
    ctx.arc(cross.x, cross.y, cross.ring, 0, Math.PI * 2);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  }
}

function drawScale(ctx: CanvasRenderingContext2D, scale: ScaleLayout): void {
  const fs = scale.fontSize;
  ctx.beginPath();
  strokeLines(ctx, scale.ticks);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
  ctx.lineWidth = Math.max(2, fs * 0.16);
  ctx.stroke();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(1, fs * 0.07);
  ctx.stroke();

  ctx.font = boldFont(fs);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { text, x, y, width } of scale.labels) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(x - width / 2 - fs * 0.2, y - fs * 0.6, width + fs * 0.4, fs * 1.2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, x, y + fs * 0.05);
  }
}

/**
 * What belongs to the surface as a whole, drawn once on top: cross, scale, name, size info and color bars,
 * the names of the given projectors and the logo.
 */
function drawSurfaceElements(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  labelled: readonly ProjectorCrop[],
  { scale = 1, logoImage }: DrawProjectionOptions,
): void {
  const measure: Measure = (text, size) => {
    ctx.font = boldFont(size);
    return ctx.measureText(text).width;
  };
  const meterScale = s.showMeterScale ? getScaleLayout(s, metrics, measure) : null;
  const band = meterScale?.band ?? { x: 0, y: 0 };
  const center = getCenterLayout(s, metrics, band, measure);

  if (center.cross) drawCross(ctx, center.cross, getLineWidth(metrics), getCrossColor(s));
  if (meterScale) drawScale(ctx, meterScale);
  if (center.name) drawOutlinedText(ctx, center.name, SCREEN_NAME_COLOR, scale);
  for (const info of center.info) drawOutlinedText(ctx, info, '#ffffff', scale, INFO_EDGE);
  if (center.bars) drawColorBars(ctx, center.bars, scale);
  const logo = resolveLogo(s, logoImage);
  const image = logo && logo !== 'default' ? logo : null;
  const imageBox = image && getProjectionLogoBox(metrics, band, { width: image.naturalWidth, height: image.naturalHeight });
  const showNames = s.showProjectorIds && !metrics.simple;
  const obstacles =
    showNames || logo === 'default'
      ? { ...getLabelObstacles(metrics, center, meterScale, measure), inner: getInnerBox(metrics, band) }
      : null;
  const mark = logo === 'default' && obstacles ? getProjectionMarkPlace(s, metrics, measure, center, band, obstacles) : null;

  if (showNames && obstacles) {
    const names = getProjectorLabels(s, metrics, measure, { ...obstacles, logo: mark?.box ?? imageBox });
    for (const { index } of labelled) {
      const name = names[index];
      if (name) drawOutlinedText(ctx, name, '#ffffff', scale);
    }
  }
  if (mark) drawMark(ctx, mark.box, mark.contour);
  else if (image && imageBox) drawCustomLogo(ctx, image, imageBox, scale);
}

function requireCrop(metrics: SurfaceMetrics, index: number): ProjectorCrop {
  const crop = metrics.crops[index];
  if (!crop) throw new Error(`There is no projector ${index + 1} on this surface`);
  return crop;
}

/**
 * The picture of one projector without ramps, for a target of the size of its image times the scale.
 * It is a cut of the whole image, so the grid, the name, the bars and the logo continue on the neighbors.
 */
export function drawProjectorPicture(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  index: number,
  options: DrawProjectionOptions = {},
): void {
  const crop = requireCrop(metrics, index);
  ctx.save();
  setImageTransform(ctx, options.scale ?? 1, crop);
  drawProjectorBackground(ctx, s, metrics, crop);
  drawBorder(ctx, metrics, crop);
  drawSurfaceElements(ctx, s, metrics, [crop], options);
  ctx.restore();
}

/**
 * Multiplies what is on the target with the ramps of one projector; edges without a neighbor stay as they are.
 * The transform of the context must map the image to the target.
 */
export function applyRamps(
  ctx: CanvasRenderingContext2D,
  metrics: SurfaceMetrics,
  crop: ProjectorCrop,
  level: (t: number) => number,
): void {
  const { x, y, width, height, col, row } = crop;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  const pass = (share: number, before: boolean, after: boolean, gradient: () => CanvasGradient): void => {
    if (!share || !(before || after)) return;
    const fill = gradient();
    for (const [at, value] of getRampStops(share, before, after, level)) {
      fill.addColorStop(at, `rgba(0, 0, 0, ${value.toFixed(4)})`);
    }
    ctx.fillStyle = fill;
    // A little larger than the image, so rounding never cuts an edge row away
    ctx.fillRect(x - 2, y - 2, width + 4, height + 4);
  };
  pass(metrics.overlapX / width, col > 0, col < metrics.across - 1, () => ctx.createLinearGradient(x, 0, x + width, 0));
  pass(metrics.overlapY / height, row > 0, row < metrics.down - 1, () => ctx.createLinearGradient(0, y, 0, y + height));
  ctx.restore();
}

/** Puts black behind what the ramps made transparent, which turns transparency into darkness. */
export function fillBehind(ctx: CanvasRenderingContext2D, area: Rect): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#000000';
  ctx.fillRect(area.x - 2, area.y - 2, area.width + 4, area.height + 4);
  ctx.restore();
}

/** Pixel value of a ramp: the light share corrected for the gamma of the projector. */
export function rampValue(s: SurfaceConfig): (t: number) => number {
  return (t) => blendRamp(s.blendCurve, t) ** (1 / s.gamma);
}

/**
 * The PNG a projector gets: its picture, faded out towards the neighbors when the ramps are on.
 * The target must be a canvas of its own, of the size of the projector image times the scale.
 */
export function drawProjectorOutput(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  index: number,
  options: DrawProjectionOptions = {},
): void {
  drawProjectorPicture(ctx, s, metrics, index, options);
  if (!s.blendRamps) return;
  const crop = requireCrop(metrics, index);
  ctx.save();
  setImageTransform(ctx, options.scale ?? 1, crop);
  applyRamps(ctx, metrics, crop, rampValue(s));
  fillBehind(ctx, crop);
  ctx.restore();
}

/** What lies under the surface elements in the image of one projector. */
function drawProjectorBackground(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  crop: ProjectorCrop,
): void {
  drawGrid(ctx, s, metrics, crop, THEMES[getProjectorColor(s, crop.index)].main);
  if (s.showOverlapZones) drawOverlapZones(ctx, metrics, getOverlapZones(metrics, crop));
  drawProjectorGuides(ctx, s, metrics, crop);
}

/**
 * The backgrounds of projectors that differ: each gets linear ramps and they are added up, a cross-fade
 * whose weights are 1 everywhere.
 */
function drawCrossFaded(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  scale: number,
  createLayer: (width: number, height: number) => HTMLCanvasElement,
): void {
  // An opaque base, so that rounding in the overlaps can never leave the PNG translucent
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, metrics.width, metrics.height);
  for (const crop of metrics.crops) {
    const layer = createLayer(crop.width * scale, crop.height * scale);
    const lctx = getContext(layer);
    setImageTransform(lctx, scale, crop);
    drawProjectorBackground(lctx, s, metrics, crop);
    applyRamps(lctx, metrics, crop, (t) => t);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(layer, crop.x, crop.y, crop.width, crop.height);
    ctx.restore();
    releaseCanvas(layer);
  }
}

/**
 * The whole surface as one continuous picture, for a media server that splits and blends it itself: it never
 * contains ramps or a brightened overlap. The target is the size of the image times the scale.
 */
export function drawSurfacePicture(
  ctx: CanvasRenderingContext2D,
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  options: DrawProjectionOptions = {},
): void {
  if (metrics.count === 1) {
    drawProjectorPicture(ctx, s, metrics, 0, options);
    return;
  }
  const { scale = 1, createLayer = createLayerCanvas } = options;
  const image = { x: 0, y: 0, width: metrics.width, height: metrics.height };
  ctx.save();
  setImageTransform(ctx, scale, image);
  if (projectorsDiffer(s, metrics)) {
    drawCrossFaded(ctx, s, metrics, scale, createLayer);
  } else {
    drawGrid(ctx, s, metrics, image, THEMES[getProjectorColor(s, 0)].main);
    if (s.showOverlapZones) drawOverlapZones(ctx, metrics, getSeamZones(metrics));
  }
  drawBorder(ctx, metrics, image);
  drawSurfaceElements(ctx, s, metrics, metrics.crops, options);
  ctx.restore();
}
