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

/** The panel chosen for the logo, and whether only the smaller mark fits the screen. */
export interface LogoPanel extends PanelIndex {
  small: boolean;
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
 * The mark made smaller around its middle until it is clear of `blocked`. For the preview, whose cells can have
 * other proportions than the export: the texts then take another share of the panel that the export chose.
 */
export function shrinkClear(mark: Box, blocked: readonly Box[]): Box {
  let box = mark;
  while (box.h * 0.9 >= MIN_MARK_HEIGHT && blocked.some((b) => overlaps(box, b))) {
    box = getMarkBox(box.x + box.w / 2, box.y + box.h / 2, box.h * 0.9);
  }
  return box;
}

/** Where the number goes in the panel with the mark: its left end and middle, measured from the shorter side. */
export function getCornerNumberPosition(p: Grid, { row, col }: PanelIndex): { x: number; y: number } {
  const side = Math.min(p.panelResX, p.panelResY);
  return { x: col * p.panelResX + side * 0.08, y: row * p.panelResY + side * 0.14 };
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
 * neither finds room or the mark would be too small.
 */
export function findLogoPanel(p: Grid, blocked: readonly Box[], circles: CornerCircles): LogoPanel | null {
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
 * right to left: not removed, the mark clear of `blocked` (texts and color bars) and, if any panel allows it, of
 * the corner circles.
 */
function findPanelFor(
  p: Grid,
  small: boolean,
  removed: ReadonlySet<string>,
  blocked: readonly Box[],
  circles: CornerCircles,
): PanelIndex | null {
  const h = getPanelMarkHeight(p, small);
  if (!(h >= MIN_MARK_HEIGHT)) return null;
  const air = h * 0.1;
  let onCircle: PanelIndex | null = null;
  for (let row = p.rows - 1; row >= 0; row--) {
    for (let col = p.cols - 1; col >= 0; col--) {
      // The dark cells of the checkerboard
      if ((row + col) % 2 === 0 || removed.has(panelKey(row + 1, col + 1))) continue;
      const mark = getPanelMarkBox(p, { row, col }, small);
      const box = { x: mark.x - air, y: mark.y - air, w: mark.w + air * 2, h: mark.h + air * 2 };
      if (blocked.some((b) => overlaps(box, b))) continue;
      if (!circles.centers.some((center) => reachesCircle(box, center, circles.radius))) return { row, col };
      onCircle ??= { row, col };
    }
  }
  return onCircle;
}
