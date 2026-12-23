/** Which panel of an LED screen carries the default logo, and where the mark and the panel number sit in it. */
import type { PatternConfig } from '../types/pattern';
import { getMarkBox } from './logoMark';
import { panelKey } from './panels';
import { getDefaultLogoHeight, getLogoLimits, type Box, type CornerCircles } from './patternGeometry';

/** A smaller mark is a blot, better none. */
const MIN_MARK_HEIGHT = 8;

type Grid = Pick<PatternConfig, 'cols' | 'rows' | 'panelResX' | 'panelResY' | 'removedPanels'>;

/** 0-based, unlike the labels. */
export interface PanelIndex {
  row: number;
  col: number;
}

/** The corner of the panel that its number moves to, the best first. */
const NUMBER_CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

export type NumberCorner = (typeof NUMBER_CORNERS)[number];

/** The panel chosen for the logo, whether only the smaller mark fits the screen, and where its number goes. */
export interface LogoPanel extends PanelIndex {
  small: boolean;
  corner: NumberCorner;
}

/** On smaller panels the number runs into the mark. */
const MIN_PANEL_SIDE = 18;

/** Font size of the panel numbers; the one in the logo panel is drawn at 70% of it. */
export function getPanelNumberSize(p: Grid): number {
  return Math.max(8, Math.round(Math.min(p.panelResX, p.panelResY) * 0.18));
}

export function getCornerNumberSize(p: Grid): number {
  return getPanelNumberSize(p) * 0.7;
}

/**
 * 56% of the shorter panel side. On screens of few large panels it is held down to the height of a corner logo,
 * but not under 30% of the side; `small` is without that floor, for where the larger mark fits nowhere.
 */
export function getPanelMarkHeight(p: Grid, small = false): number {
  const { maxW, maxH } = getLogoLimits(p.cols * p.panelResX, p.rows * p.panelResY);
  const side = Math.min(p.panelResX, p.panelResY);
  const corner = getDefaultLogoHeight(maxW, maxH);
  return Math.min(side * 0.56, small ? corner : Math.max(corner, side * 0.3));
}

export function getPanelMarkBox(p: Grid, { row, col }: PanelIndex, small = false): Box {
  return getMarkBox((col + 0.5) * p.panelResX, (row + 0.54) * p.panelResY, getPanelMarkHeight(p, small));
}

/**
 * The mark made smaller around its middle until it is clear of `blocked`, or null when it cannot get clear. For
 * the preview, whose cells can have other proportions than the export: the texts then take another share of the
 * panel that the export chose.
 */
export function shrinkClear(mark: Box, blocked: readonly Box[]): Box | null {
  let box = mark;
  while (blocked.some((b) => overlaps(box, b))) {
    if (box.h * 0.9 < MIN_MARK_HEIGHT) return null;
    box = getMarkBox(box.x + box.w / 2, box.y + box.h / 2, box.h * 0.9);
  }
  return box;
}

/**
 * Where the number goes in the panel with the mark: its outer end and middle, measured from the shorter side.
 * The lower corners sit a little closer to the edge, as the mark is below the middle.
 */
export function getCornerNumberPosition(
  p: Grid,
  { row, col }: PanelIndex,
  corner: NumberCorner = 'tl',
): { x: number; y: number; align: 'left' | 'right' } {
  const side = Math.min(p.panelResX, p.panelResY);
  const left = corner === 'tl' || corner === 'bl';
  const top = corner === 'tl' || corner === 'tr';
  return {
    x: left ? col * p.panelResX + side * 0.08 : (col + 1) * p.panelResX - side * 0.08,
    y: top ? row * p.panelResY + side * 0.14 : (row + 1) * p.panelResY - side * 0.1,
    align: left ? 'left' : 'right',
  };
}

/** The room the corner number takes. Its width is that of the bold digits and comma of Arial, rounded up. */
export function getCornerNumberBox(p: Grid, panel: PanelIndex, corner: NumberCorner): Box {
  const { x, y, align } = getCornerNumberPosition(p, panel, corner);
  const size = getCornerNumberSize(p);
  const digits = String(panel.row + 1).length + String(panel.col + 1).length;
  const w = (digits * 0.56 + 0.28) * size;
  const h = size * 0.75;
  return { x: align === 'left' ? x : x - w, y: y - h / 2, w, h };
}

/** The first corner, `preferred` before the others, where the number is clear of `blocked` and of the mark. */
export function findNumberCorner(
  p: Grid,
  panel: PanelIndex,
  blocked: readonly Box[],
  mark: Box,
  preferred: NumberCorner = 'tl',
): NumberCorner | null {
  const free = (corner: NumberCorner) => {
    const box = getCornerNumberBox(p, panel, corner);
    return !overlaps(box, mark) && !blocked.some((b) => overlaps(box, b));
  };
  return [preferred, ...NUMBER_CORNERS].find(free) ?? null;
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** Whether the box reaches the disk of a corner circle. */
function reachesCircle(box: Box, [cx, cy]: readonly [number, number], radius: number): boolean {
  const dx = cx - Math.min(box.x + box.w, Math.max(box.x, cx));
  const dy = cy - Math.min(box.y + box.h, Math.max(box.y, cy));
  return dx * dx + dy * dy < radius * radius;
}

/**
 * The panel for the logo: with the larger mark if any panel takes it, else with the smaller one. Null when
 * neither finds room, or the mark or the panels would be too small.
 */
export function findLogoPanel(p: Grid, blocked: readonly Box[], circles: CornerCircles): LogoPanel | null {
  if (!(Math.min(p.panelResX, p.panelResY) >= MIN_PANEL_SIDE)) return null;
  const removed = new Set(p.removedPanels);
  for (const small of [false, true]) {
    if (small && getPanelMarkHeight(p, true) === getPanelMarkHeight(p)) break;
    const panel = findPanelFor(p, small, removed, blocked, circles);
    if (panel) return { ...panel, small };
  }
  return null;
}

/**
 * The first usable dark panel for one size of the mark, looking from the bottom row upwards and in each row from
 * right to left: not removed, the mark clear of `blocked` (texts and color bars), a corner of the panel clear
 * for its number and, if any panel allows it, the mark clear of the corner circles. The number counts even when
 * numbers are off, so that the logo stays put when they are switched.
 */
function findPanelFor(
  p: Grid,
  small: boolean,
  removed: ReadonlySet<string>,
  blocked: readonly Box[],
  circles: CornerCircles,
): (PanelIndex & { corner: NumberCorner }) | null {
  const h = getPanelMarkHeight(p, small);
  if (!(h >= MIN_MARK_HEIGHT)) return null;
  const air = h * 0.1;
  let onCircle: (PanelIndex & { corner: NumberCorner }) | null = null;
  for (let row = p.rows - 1; row >= 0; row--) {
    for (let col = p.cols - 1; col >= 0; col--) {
      // The dark cells of the checkerboard
      if ((row + col) % 2 === 0 || removed.has(panelKey(row + 1, col + 1))) continue;
      const mark = getPanelMarkBox(p, { row, col }, small);
      const box = { x: mark.x - air, y: mark.y - air, w: mark.w + air * 2, h: mark.h + air * 2 };
      if (blocked.some((b) => overlaps(box, b))) continue;
      const corner = findNumberCorner(p, { row, col }, blocked, mark);
      if (!corner) continue;
      if (!circles.centers.some((center) => reachesCircle(box, center, circles.radius))) return { row, col, corner };
      onCircle ??= { row, col, corner };
    }
  }
  return onCircle;
}
