/**
 * Layout of the projection test pattern (no canvas), so it can be tested. All coordinates are px of the whole
 * image; text widths come from a `measure` function.
 */
import type { Rect } from '../types/canvas';
import type { GridOrigin, SurfaceConfig } from '../types/surface';
import {
  getGridStep,
  getProjectorColor,
  getProjectorName,
  roundFactor,
  type ProjectorCrop,
  type SurfaceMetrics,
} from './projection';
import { fitFontSize, fitImageBox, measureDefaultLogoBox, type Box } from './patternGeometry';

/** Width of `text` in the bold pattern font of `size` px. */
export type Measure = (text: string, size: number) => number;

export interface Line {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PlacedText {
  text: string;
  /** Middle of the text. */
  x: number;
  y: number;
  size: number;
}

/** Up to two decimals, with a point and without trailing zeros. */
export function formatDecimal(value: number): string {
  return String(+value.toFixed(2));
}

/** The image of one projector; line widths and text limits come from it, the same for all of a surface. */
function outputSize(metrics: SurfaceMetrics): { width: number; height: number; side: number } {
  const { width, height } = metrics.crops[0] ?? metrics;
  return { width, height, side: Math.min(width, height) };
}

/** Width of the basic line (border, circle, diagonals, overlap zones). */
export function getLineWidth(metrics: SurfaceMetrics): number {
  return Math.max(2, Math.round(outputSize(metrics).side / 400));
}

/** Width of a grid line; every fifth one is stronger, for counting. */
export function getGridLineWidth(metrics: SurfaceMetrics, major: boolean): number {
  return Math.max(1, outputSize(metrics).side / 900) * (major ? 2.4 : 1.4);
}

export function isMajorLine(cellIndex: number): boolean {
  return cellIndex % 5 === 0;
}

interface GridAxes {
  /** Zero point of the grid. */
  x: number;
  y: number;
  /** Direction in which the meters count up. */
  dx: 1 | -1;
  dy: 1 | -1;
}

/** From a corner the meters count into the surface; from the center to the right and up, as on paper. */
export function getGridAxes(origin: GridOrigin, surface: Rect): GridAxes {
  const right = origin === 'tr' || origin === 'br';
  const bottom = origin === 'bl' || origin === 'br';
  const center = origin === 'c';
  return {
    x: surface.x + (center ? surface.width / 2 : right ? surface.width : 0),
    y: surface.y + (center ? surface.height / 2 : bottom ? surface.height : 0),
    dx: right ? -1 : 1,
    dy: center || bottom ? -1 : 1,
  };
}

/** Side of one drawn grid square, px. */
export function getCellPx(s: SurfaceConfig, metrics: SurfaceMetrics): number {
  return (s.cellM * getGridStep(s, metrics)) / metrics.mPerPx;
}

/** First and last whole step, counted from `zero`, inside [from, to]. */
function stepRange(zero: number, from: number, to: number, step: number): [number, number] {
  return [Math.ceil((from - zero) / step - 1e-6), Math.floor((to - zero) / step + 1e-6)];
}

/** Whether neighboring projectors draw different pictures, which then cross-fade in the picture of the whole surface. */
export function projectorsDiffer(s: SurfaceConfig, metrics: SurfaceMetrics): boolean {
  if (metrics.count < 2) return false;
  if (s.showCenterCircle || s.showDiagonals) return true;
  const colored = s.showCheckerboard || s.showVerticalLines || s.showHorizontalLines;
  return colored && metrics.crops.some((c) => getProjectorColor(s, c.index) !== getProjectorColor(s, 0));
}

/** The parts of one projector image that it shares with a neighbor. */
export function getOverlapZones(metrics: SurfaceMetrics, crop: ProjectorCrop): Rect[] {
  const { overlapX: ox, overlapY: oy } = metrics;
  const { x, y, width, height, col, row } = crop;
  const zones: Rect[] = [];
  if (ox && col > 0) zones.push({ x, y, width: ox, height });
  if (ox && col < metrics.across - 1) zones.push({ x: x + width - ox, y, width: ox, height });
  if (oy && row > 0) zones.push({ x, y, width, height: oy });
  if (oy && row < metrics.down - 1) zones.push({ x, y: y + height - oy, width, height: oy });
  return zones;
}

/** Every seam once, over the whole image, for the picture of the whole surface. */
export function getSeamZones(metrics: SurfaceMetrics): Rect[] {
  const { overlapX: ox, overlapY: oy, width, height, crops } = metrics;
  const zones: Rect[] = [];
  for (const crop of crops) {
    if (ox && crop.row === 0 && crop.col > 0) zones.push({ x: crop.x, y: 0, width: ox, height });
    if (oy && crop.col === 0 && crop.row > 0) zones.push({ x: 0, y: crop.y, width, height: oy });
  }
  return zones;
}

export interface ScaleLayout {
  fontSize: number;
  /** Width of the band that ticks and numbers take on the left and right (x), top and bottom (y). */
  band: { x: number; y: number };
  ticks: Line[];
  /** Numbers of meters; `width` is the measured text width. */
  labels: Array<{ text: string; x: number; y: number; width: number }>;
}

/** Ticks and meter numbers along the edges of the surface. */
export function getScaleLayout(s: SurfaceConfig, metrics: SurfaceMetrics, measure: Measure): ScaleLayout {
  const { surface } = metrics;
  const axes = getGridAxes(s.origin, surface);
  const cell = getCellPx(s, metrics);
  const unit = s.cellM * getGridStep(s, metrics);
  const output = outputSize(metrics);
  // Measured against one projector, like the other sizes, so the numbers do not grow with the grid
  const base = Math.min(surface.width, surface.height, output.width, output.height);
  const fs = Math.max(9, base * 0.034);
  const major = fs * 0.55;
  const right = surface.x + surface.width;
  const bottom = surface.y + surface.height;

  const text = (at: number) => formatDecimal(at * unit);
  const [x0, x1] = stepRange(axes.x, surface.x, right, cell);
  const [y0, y1] = stepRange(axes.y, surface.y, bottom, cell);
  // The longest numbers are at the ends
  const widest = (a: number, b: number, d: number) =>
    Math.max(...[a, a + 1, b - 1, b].map((at) => measure(text(at * d), fs)));
  const wx = widest(x0, x1, axes.dx);
  const wy = widest(y0, y1, axes.dy);

  // A side gets numbers only while they leave most of the image free
  const colW = major + fs * 0.5 + wy;
  const rowH = major + fs * 1.6;
  const rows = rowH * 2 < surface.height * 0.5;
  const cols = colW * 2 < surface.width * 0.5;

  // Ticks: tenths, fifths or halves of a cell, whatever still can be told apart
  const parts = [10, 5, 2].find((n) => cell / n >= fs * 0.28) ?? 1;
  const step = cell / parts;
  const tickLength = (at: number) => (at % parts === 0 ? major : parts === 10 && at % 5 === 0 ? fs * 0.4 : fs * 0.25);
  const ticks: Line[] = [];
  const [tx0, tx1] = stepRange(axes.x, surface.x, right, step);
  const [ty0, ty1] = stepRange(axes.y, surface.y, bottom, step);
  for (let at = tx0; at <= tx1; at++) {
    const x = axes.x + at * step;
    const t = tickLength(at);
    ticks.push({ x1: x, y1: surface.y, x2: x, y2: surface.y + t }, { x1: x, y1: bottom, x2: x, y2: bottom - t });
  }
  for (let at = ty0; at <= ty1; at++) {
    const y = axes.y + at * step;
    const t = tickLength(at);
    ticks.push({ x1: surface.x, y1: y, x2: surface.x + t, y2: y }, { x1: right, y1: y, x2: right - t, y2: y });
  }

  const labels: ScaleLayout['labels'] = [];
  const add = (label: string, x: number, y: number) => labels.push({ text: label, x, y, width: measure(label, fs) });
  // Numbers skip cells so that they never touch each other or the numbers of the other sides
  if (rows) {
    const skip = roundFactor(cell, wx + fs * 1.1);
    const side = cols ? colW + fs * 0.4 : fs * 0.3;
    for (let at = Math.ceil(x0 / skip) * skip; at <= x1; at += skip) {
      const x = axes.x + at * cell;
      const label = text(at * axes.dx);
      const half = measure(label, fs) / 2 + fs * 0.2;
      if (x - half < surface.x + side || x + half > right - side) continue;
      add(label, x, surface.y + major + fs * 0.85);
      add(label, x, bottom - major - fs * 0.85);
    }
  }
  if (cols) {
    const skip = roundFactor(cell, fs * 1.7);
    const side = rows ? rowH + fs * 0.3 : fs * 0.3;
    for (let at = Math.ceil(y0 / skip) * skip; at <= y1; at += skip) {
      const y = axes.y + at * cell;
      const label = text(at * axes.dy);
      if (y - fs * 0.6 < surface.y + side || y + fs * 0.6 > bottom - side) continue;
      add(label, surface.x + major + fs * 0.4 + wy / 2, y);
      add(label, right - major - fs * 0.4 - wy / 2, y);
    }
  }
  return { fontSize: fs, band: { x: cols ? colW : major, y: rows ? rowH : major }, ticks, labels };
}

/** Size that fits `maxWidth`; 0 (not drawn) when the text would be too small to read. */
export function fitText(measure: Measure, text: string, size: number, maxWidth: number): number {
  const fitted = fitFontSize(size, measure(text, size), maxWidth, 0);
  return fitted < 5 ? 0 : fitted;
}

/** Red, or bright green where red squares would hide it. Never white or light blue: those are grid and circle. */
export function getCrossColor(s: SurfaceConfig): string {
  const perProjector = s.projectorColors && s.mode === 'projectors';
  const reddish = s.colorTheme === 'red' || s.colorTheme === 'orange' || s.colorTheme === 'magenta';
  return perProjector || reddish ? '#76ff03' : '#ff1744';
}

export interface CenterLayout {
  name: PlacedText | null;
  info: PlacedText[];
  /** Target ring of the center cross, and its line segments; null without the cross. */
  cross: { x: number; y: number; ring: number; lines: Line[] } | null;
  bars: Box | null;
}

/**
 * The arms of the cross, edge to edge. The arm upwards is interrupted by the text above the middle
 * (`textGap`: its top and bottom), so it never crosses letters.
 */
export function getCrossLines(surface: Rect, line: number, textGap: [number, number] | null): Line[] {
  const cx = surface.x + surface.width / 2;
  const cy = surface.y + surface.height / 2;
  const bottom = surface.y + surface.height;
  const horizontal = { x1: surface.x, y1: cy, x2: surface.x + surface.width, y2: cy };
  if (!textGap) return [horizontal, { x1: cx, y1: surface.y, x2: cx, y2: bottom }];
  const pad = line * 5;
  const lines = [horizontal];
  if (textGap[0] - pad > surface.y) lines.push({ x1: cx, y1: surface.y, x2: cx, y2: textGap[0] - pad });
  lines.push({ x1: cx, y1: Math.min(cy, textGap[1] + pad), x2: cx, y2: bottom });
  return lines;
}

/**
 * The middle of the surface: name and size above it, color bars below, so the middle point itself stays free.
 * Without the cross and the bars the text sits in the middle. `band` is the room taken by the meter scale.
 */
export function getCenterLayout(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  band: { x: number; y: number },
  measure: Measure,
): CenterLayout {
  const { surface } = metrics;
  const output = outputSize(metrics);
  const cx = surface.x + surface.width / 2;
  const cy = surface.y + surface.height / 2;
  const hh = Math.min(output.height, surface.height);
  const ww = surface.width - band.x * 2;
  const barW = Math.min(
    surface.width * 0.52,
    Math.max(surface.width * 0.36, output.side * 0.92),
    output.width * 0.9,
    ww * 0.94,
  );
  const barH = Math.min(hh * 0.2, barW * 0.28);

  const name = s.showSurfaceName ? s.name.trim() : '';
  const nameSize = name ? fitText(measure, name, hh * 0.125, Math.min(ww * 0.94, Math.max(barW, surface.width * 0.4))) : 0;
  const info = s.showSizeInfo
    ? [`${formatDecimal(s.widthM)} x ${formatDecimal(s.heightM)} m`, `${metrics.width} x ${metrics.height} px`]
    : [];
  const infoSize = info.length ? Math.min(...info.map((t) => fitText(measure, t, hh * 0.046, ww * 0.94))) : 0;

  const ring = Math.min(hh, surface.width) * 0.034;
  const textH = nameSize * 1.02 + info.length * infoSize * 1.3;
  const gap = s.showCenterCross ? ring * 1.5 : hh * 0.025;
  const textTop = s.showCenterCross || s.showColorBars ? cy - gap - textH : cy - textH / 2;
  const line = getLineWidth(metrics);

  let y = textTop + nameSize * 0.52;
  const namePlace = nameSize ? { text: name, x: cx, y, size: nameSize } : null;
  y += nameSize * 0.5 + infoSize * 0.68;
  const infoPlaces = infoSize ? info.map((text, i) => ({ text, x: cx, y: y + i * infoSize * 1.3, size: infoSize })) : [];

  return {
    name: namePlace,
    info: infoPlaces,
    cross: s.showCenterCross
      ? { x: cx, y: cy, ring, lines: getCrossLines(surface, line, textH ? [textTop, textTop + textH] : null) }
      : null,
    bars: s.showColorBars ? { x: cx - barW / 2, y: s.showCenterCross || textH ? cy + gap : cy - barH / 2, w: barW, h: barH } : null,
  };
}

/** Outline widths of the texts as a share of their size; small text needs more to stay readable. */
export const TEXT_EDGE = 0.08;
export const INFO_EDGE = 0.22;

/** The area a text covers, its outline included. */
export function getTextBox({ text, x, y, size }: PlacedText, measure: Measure, edge = TEXT_EDGE): Box {
  const w = measure(text, size) + size * edge;
  const h = size * (1 + edge);
  return { x: x - w / 2, y: y - h / 2, w, h };
}

/** What a projector name must not cover: the center block and the meter numbers. */
export function getLabelObstacles(
  metrics: SurfaceMetrics,
  center: CenterLayout,
  scale: ScaleLayout | null,
  measure: Measure,
): Pick<LabelObstacles, 'center' | 'numbers'> {
  const boxes: Box[] = [];
  if (center.name) boxes.push(getTextBox(center.name, measure));
  for (const info of center.info) boxes.push(getTextBox(info, measure, INFO_EDGE));
  if (center.cross) {
    // The ring with the outer half of its dark edge
    const { x, y, ring } = center.cross;
    const reach = ring + getLineWidth(metrics) * 2.5;
    boxes.push({ x: x - reach, y: y - reach, w: reach * 2, h: reach * 2 });
  }
  if (center.bars) boxes.push(center.bars);
  const fs = scale?.fontSize ?? 0;
  const numbers = (scale?.labels ?? []).map(({ x, y, width }) => ({
    x: x - width / 2 - fs * 0.2,
    y: y - fs * 0.6,
    w: width + fs * 0.4,
    h: fs * 1.2,
  }));
  return { center: boxes, numbers };
}

function touches(a: Box, b: Box): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

/**
 * The middle point with the lowest `cost` for a box of w x h that stays inside `area` and touches nothing in
 * `blocked`, or null. Each coordinate is tried unchanged from `from` and at every edge.
 */
function bestFree(
  from: { x: number; y: number },
  cost: (x: number, y: number) => number,
  { w, h }: { w: number; h: number },
  area: Box,
  blocked: readonly Box[],
): { x: number; y: number } | null {
  const minX = area.x + w / 2;
  const maxX = area.x + area.w - w / 2;
  const minY = area.y + h / 2;
  const maxY = area.y + area.h - h / 2;
  if (minX > maxX || minY > maxY) return null;

  const near = blocked.filter((b) => touches(area, b));
  const gap = 0.5;
  const xs = [from.x, minX, maxX, ...near.flatMap((b) => [b.x - w / 2 - gap, b.x + b.w + w / 2 + gap])];
  const ys = [from.y, minY, maxY, ...near.flatMap((b) => [b.y - h / 2 - gap, b.y + b.h + h / 2 + gap])];
  const inside = (values: number[], min: number, max: number) => [...new Set(values)].filter((v) => v >= min && v <= max);
  const candidates = inside(xs, minX, maxX).flatMap((x) =>
    inside(ys, minY, maxY).map((y) => ({ x, y, cost: cost(x, y) })),
  );
  candidates.sort((a, b) => a.cost - b.cost);
  const free = candidates.find(({ x, y }) => !near.some((b) => touches({ x: x - w / 2, y: y - h / 2, w, h }, b)));
  return free ? { x: free.x, y: free.y } : null;
}

export interface LabelObstacles {
  /** The center block. Never covered; a name in its way becomes a tag. */
  center: readonly Box[];
  /** The meter numbers. Never covered; a name steps aside. */
  numbers: readonly Box[];
  /** Avoided while there is room. */
  logo: Box | null;
  /** The surface inside its meter scale: the corner a moved name goes to is taken from it. */
  inner?: Box;
}

/** The surface without the bands of the meter scale. */
export function getInnerBox({ surface }: SurfaceMetrics, band: { x: number; y: number }): Box {
  return { x: surface.x + band.x, y: surface.y + band.y, w: surface.width - band.x * 2, h: surface.height - band.y * 2 };
}

/** Size of a name that had to move, as a share of its own: clearly a tag, not a line of the surface text. */
const CORNER_SIZE = 0.6;

function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** Blocked boxes with air around them, so a name does not read as part of what it moved away from. */
function widen(boxes: readonly Box[], air: number): Box[] {
  return boxes.map((b) => ({ x: b.x - air, y: b.y - air, w: b.w + air * 2, h: b.h + air * 2 }));
}

/** The first corner of `area` that is free, the top left one first; null when none is. */
function freeCorner(label: PlacedText, area: Box, measure: Measure, blocked: readonly Box[]): PlacedText | null {
  const { w, h } = getTextBox(label, measure);
  const air = label.size * 0.3;
  if (w + air * 2 > area.w || h + air * 2 > area.h) return null;
  const widened = widen(blocked, air);
  const left = area.x + air;
  const right = area.x + area.w - air - w;
  const top = area.y + air;
  const bottom = area.y + area.h - air - h;
  for (const [x, y] of [
    [left, top],
    [right, top],
    [left, bottom],
    [right, bottom],
  ] as const) {
    if (!widened.some((b) => touches({ x, y, w, h }, b))) return { ...label, x: x + w / 2, y: y + h / 2 };
  }
  return null;
}

/**
 * Keeps a projector name where it is unless it would cover something. A name that only meets the meter numbers or
 * the logo moves to the nearest free place of the part of the image that only its projector shows. One that would
 * meet the center block, or has no such place, becomes a smaller tag in a corner
 * (the top left one first) of that part. Without a free corner the tag
 * goes to the free place there that is farthest from the center block, shrinking further only when there is no
 * room. With no such part left (very wide overlaps) the whole image of the projector is searched.
 */
function placeLabel(
  label: PlacedText,
  metrics: SurfaceMetrics,
  crop: ProjectorCrop,
  measure: Measure,
  { center, numbers, logo, inner }: LabelObstacles,
): PlacedText {
  const blocks = [...center, ...numbers];
  const all = logo ? [...blocks, logo] : blocks;
  const box = getTextBox(label, measure);
  if (!label.size || !all.some((b) => touches(box, b))) return label;

  const margin = getLineWidth(metrics) * 1.5;
  const left = crop.col > 0 ? metrics.overlapX : 0;
  const right = crop.col < metrics.across - 1 ? metrics.overlapX : 0;
  const top = crop.row > 0 ? metrics.overlapY : 0;
  const bottom = crop.row < metrics.down - 1 ? metrics.overlapY : 0;
  const own = {
    x: crop.x + left + margin,
    y: crop.y + top + margin,
    w: crop.width - left - right - margin * 2,
    h: crop.height - top - bottom - margin * 2,
  };
  const whole = { x: crop.x + margin, y: crop.y + margin, w: crop.width - margin * 2, h: crop.height - margin * 2 };

  // Inside the meter scale; a projector that shows hardly any of the surface keeps its own part
  const cornerArea = (inner && intersect(own, inner)) ?? own;

  // Only the scale or the logo are in the way: the name steps aside at its full size
  if (!center.some((b) => touches(box, b))) {
    // Sideways counts less than up or down, so that the names of a row stay on one line
    const cost = (x: number, y: number) => (x - label.x) ** 2 + ((y - label.y) * 4) ** 2;
    const blocked = widen(all, label.size * 0.15);
    const spot = bestFree(label, cost, box, cornerArea, blocked) ?? bestFree(label, cost, box, own, blocked);
    if (spot) return { ...label, ...spot };
  }

  const corner = { ...label, size: label.size * CORNER_SIZE };
  if (corner.size >= 5) {
    for (const blocked of logo ? [all, blocks] : [blocks]) {
      const placed = freeCorner(corner, cornerArea, measure, blocked) ?? freeCorner(corner, own, measure, blocked);
      if (placed) return placed;
    }
  }

  const { surface } = metrics;
  const middle = { x: surface.x + surface.width / 2, y: surface.y + surface.height / 2 };
  // A tiny name is not shrunk out of existence
  const first = Math.max(corner.size, Math.min(label.size, 5));
  for (const blocked of logo ? [all, blocks] : [blocks]) {
    for (const [area, smallest] of [
      [own, label.size * 0.4],
      [whole, 5],
    ] as const) {
      for (let size = first; size >= smallest; size *= 0.9) {
        const sized = { ...label, size };
        const away = (x: number, y: number) => -((x - middle.x) ** 2 + (y - middle.y) ** 2);
        const spot = bestFree(label, away, getTextBox(sized, measure), area, widen(blocked, size * 0.15));
        if (spot) return { ...sized, ...spot };
      }
    }
  }
  // No room at all: better no name than a name over the surface information
  return { ...label, size: 0 };
}

/**
 * The projector name: away from the middle of the surface and out of the seams above and below, and clear of
 * the given obstacles.
 */
export function getProjectorLabel(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  crop: ProjectorCrop,
  measure: Measure,
  obstacles: LabelObstacles = { center: [], numbers: [], logo: null },
): PlacedText {
  const { surface, overlapX: ox, overlapY: oy, across, down } = metrics;
  let top = crop.y + (crop.row > 0 ? oy : 0);
  let bottom = crop.y + crop.height - (crop.row < down - 1 ? oy : 0);
  const t1 = Math.max(top, surface.y);
  const t2 = Math.min(bottom, surface.y + surface.height);
  if (t2 - t1 > crop.height * 0.3) {
    top = t1;
    bottom = t2;
  }
  let left = crop.x + (crop.col > 0 ? ox : 0);
  let right = crop.x + crop.width - (crop.col < across - 1 ? ox : 0);
  // Prefer the part that lands on the surface, unless hardly anything of the image does
  const v1 = Math.max(left, surface.x);
  const v2 = Math.min(right, surface.x + surface.width);
  if (v2 - v1 > crop.width * 0.15) {
    left = v1;
    right = v2;
  }
  const text = getProjectorName(s, crop.index);
  const maxWidth = Math.max((right - left) * 0.94, crop.width * 0.12);
  const size = fitText(measure, text, crop.height * (down > 1 ? 0.12 : 0.11), maxWidth);
  const low = down > 1 && crop.row >= down / 2;
  const away = (bottom - top) * (down > 1 && (low || crop.row + 1 <= down / 2) ? 0.38 : 0.135);
  const preferred = { text, x: (left + right) / 2, y: low ? bottom - away : top + away, size };
  return placeLabel(preferred, metrics, crop, measure, obstacles);
}

/** Bottom-right corner of the surface, inside the meter scale. `image`: size of a custom logo, or null. */
export function getProjectionLogoBox(
  metrics: SurfaceMetrics,
  band: { x: number; y: number },
  image: { width: number; height: number } | null,
): Box {
  const { surface } = metrics;
  const { side } = outputSize(metrics);
  const pad = Math.min(surface.width, surface.height) * 0.032;
  const maxW = Math.min(surface.width * 0.24, side * 0.42);
  const maxH = Math.min(surface.height * 0.13, side * 0.12);
  const size = image ? fitImageBox(image.width, image.height, maxW, maxH) : measureDefaultLogoBox(maxW, maxH);
  return {
    x: surface.x + surface.width - pad - band.x - size.w,
    y: surface.y + surface.height - pad - band.y - size.h,
    w: size.w,
    h: size.h,
  };
}

/**
 * Gradient stops along one axis of a projector image. `share` is the overlap as a share of the image,
 * `level(t)` the value from the outer edge (t = 0) to the inner end of a seam (t = 1).
 */
export function getRampStops(
  share: number,
  before: boolean,
  after: boolean,
  level: (t: number) => number,
): Array<[number, number]> {
  const steps = 48;
  const stops: Array<[number, number]> = [];
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  for (let i = 0; i <= steps; i++) stops.push([clamp((share * i) / steps), before ? level(i / steps) : 1]);
  for (let i = steps; i >= 0; i--) stops.push([clamp(1 - (share * i) / steps), after ? level(i / steps) : 1]);
  return stops;
}
