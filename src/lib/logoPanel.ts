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

/** 56% of the shorter panel side; on screens of few large panels no higher than a corner logo. */
export function getPanelMarkHeight(p: Grid): number {
  const { maxW, maxH } = getLogoLimits(p.cols * p.panelResX, p.rows * p.panelResY);
  return Math.min(Math.min(p.panelResX, p.panelResY) * 0.56, getDefaultLogoHeight(maxW, maxH));
}

export function getPanelMarkBox(p: Grid, { row, col }: PanelIndex): Box {
  return getMarkBox((col + 0.5) * p.panelResX, (row + 0.54) * p.panelResY, getPanelMarkHeight(p));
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
 * The first usable dark panel, looking from the bottom row upwards and in each row from right to left: not
 * removed, its mark clear of `blocked` (texts and color bars) and, if any panel allows it, of the corner
 * circles. Null when there is none or the mark would be too small.
 */
export function findLogoPanel(p: Grid, blocked: readonly Box[], circles: CornerCircles): PanelIndex | null {
  const h = getPanelMarkHeight(p);
  if (!(h >= MIN_MARK_HEIGHT)) return null;
  const removed = new Set(p.removedPanels);
  const air = h * 0.1;
  let onCircle: PanelIndex | null = null;
  for (let row = p.rows - 1; row >= 0; row--) {
    for (let col = p.cols - 1; col >= 0; col--) {
      // The dark cells of the checkerboard
      if ((row + col) % 2 === 0 || removed.has(panelKey(row + 1, col + 1))) continue;
      const mark = getPanelMarkBox(p, { row, col });
      const box = { x: mark.x - air, y: mark.y - air, w: mark.w + air * 2, h: mark.h + air * 2 };
      if (blocked.some((b) => overlaps(box, b))) continue;
      if (!circles.centers.some((center) => reachesCircle(box, center, circles.radius))) return { row, col };
      onCircle ??= { row, col };
    }
  }
  return onCircle;
}
