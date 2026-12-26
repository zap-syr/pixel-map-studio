/**
 * The drawing of one output for its PDF page (pure): its slices in the tints of their screens with the panel grid,
 * what no screen uses hatched, the side where the top of a screen is, and overlaps and overhang outlined. An SVG,
 * so that the words along a side can be turned.
 */
import { getPlacedSlices, getOutsideRects, getOverlapRects, getScreenLabel, getScreenTopSide, rotateSubRect, type PlacedSlice } from '../../lib/outputMap/geometry';
import { panelKey } from '../../lib/panels';
import { lighten, THEMES } from '../../lib/themes';
import type { Rect } from '../../types/canvas';
import type { MediaOutput } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { COLORS, contain, type Box, type Measure } from './sheet';
import { INK, markSlices, num, path } from './sliceMarks';

const GRID = '#6b7280';
const HATCH = '#d1d5db';
const HATCH_STEP = 8;
/** Panels smaller than this on paper get no grid: their lines would run into each other. */
const GRID_MIN = 4;

/** What the drawing has to show, in output pixels: the output and whatever sticks out of it. */
export function getDrawingBounds(output: MediaOutput, patterns: readonly PatternConfig[]): Rect {
  const rects = [{ x: 0, y: 0, width: output.width, height: output.height }, ...getPlacedSlices(output, patterns).map((p) => p.rect)];
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    width: Math.max(...rects.map((r) => r.x + r.width)) - x,
    height: Math.max(...rects.map((r) => r.y + r.height)) - y,
  };
}

const rectPath = (r: Rect): string => `M${num(r.x)} ${num(r.y)}h${num(r.width)}v${num(r.height)}h${num(-r.width)}z`;

/**
 * Lines at 45 degrees across the rectangle, ending at its sides (pdfmake knows no clipping). `mirrored` leans
 * them the other way.
 */
function hatchPath({ x, y, width, height }: Rect, mirrored = false): string {
  let d = '';
  const step = HATCH_STEP * Math.SQRT2;
  const across = (dx: number) => num(mirrored ? x + width - dx : x + dx);
  for (let at = step / 2; at < width + height; at += step) {
    // The line x + y = at, from its left or bottom end to its top or right one
    const x1 = Math.max(0, at - height);
    const x2 = Math.min(width, at);
    d += `M${across(x1)} ${num(y + at - x1)}L${across(x2)} ${num(y + at - x2)}`;
  }
  return d;
}

/** The panels of the slice that exist, where they lie in the output. Runs along a row of the screen are one. */
function panelRects({ slice, pattern, span, source, rect }: PlacedSlice): { runs: Rect[]; panels: Rect[] } {
  const removed = new Set(pattern.removedPanels);
  const place = (col: number, count: number, row: number): Rect => {
    const sub = {
      x: (col - span.col) * pattern.panelResX,
      y: (row - span.row) * pattern.panelResY,
      width: count * pattern.panelResX,
      height: pattern.panelResY,
    };
    const turned = rotateSubRect(sub, source, slice.rotation);
    return { ...turned, x: rect.x + turned.x, y: rect.y + turned.y };
  };
  const runs: Rect[] = [];
  const panels: Rect[] = [];
  for (let row = span.row; row < span.row + span.rows; row++) {
    let from: number | null = null;
    for (let col = span.col; col <= span.col + span.cols; col++) {
      const exists = col < span.col + span.cols && !removed.has(panelKey(row, col));
      if (exists) {
        panels.push(place(col, 1, row));
        from ??= col;
      } else if (from !== null) {
        runs.push(place(from, col - from, row));
        from = null;
      }
    }
  }
  return { runs, panels };
}

/**
 * The SVG and where it goes: the output, with what sticks out of it, as large as `slot` takes it. The flags say
 * that a slice has its thick edge without the words, or has no number.
 */
export function getOutputDrawing(
  measure: Measure,
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  slot: Box,
): { svg: string; box: Box; wordsDropped: boolean; numbersDropped: boolean } {
  const bounds = getDrawingBounds(output, patterns);
  const box = contain(slot, bounds.width / bounds.height);
  const scale = box.w / bounds.width;
  const toPaper = (r: Rect): Rect => ({
    x: (r.x - bounds.x) * scale,
    y: (r.y - bounds.y) * scale,
    width: r.width * scale,
    height: r.height * scale,
  });
  const frame = toPaper({ x: 0, y: 0, width: output.width, height: output.height });
  const placed = getPlacedSlices(output, patterns);
  const { edges, marks, wordsDropped, numbersDropped } = markSlices(
    measure,
    placed.map((p) => ({
      rect: toPaper(p.rect),
      side: getScreenTopSide(p.slice.rotation),
      name: getScreenLabel(p.pattern),
    })),
    box,
  );

  let body = path(hatchPath(frame), `stroke="${HATCH}" stroke-width="1.5" fill="none"`);
  placed.forEach((slice, i) => {
    const { runs, panels } = panelRects(slice);
    const tint = lighten(THEMES[slice.pattern.colorTheme].main, 0.8);
    body += path(runs.map((r) => rectPath(toPaper(r))).join(''), `fill="${tint}"`);
    if (Math.min(slice.pattern.panelResX, slice.pattern.panelResY) * scale >= GRID_MIN) {
      body += path(panels.map((r) => rectPath(toPaper(r))).join(''), `fill="none" stroke="${GRID}" stroke-width="0.5"`);
    }
    body += path(rectPath(toPaper(slice.rect)), `fill="none" stroke="${INK}" stroke-width="1.5"`);
    body += edges[i]!;
  });

  const overlaps = getOverlapRects(placed.map((p) => p.rect));
  const wrong = [...overlaps, ...placed.flatMap((p) => getOutsideRects(p.rect, output))];
  body += path(
    wrong.map((r) => rectPath(toPaper(r))).join(''),
    `fill="${COLORS.error}" fill-opacity="0.2" stroke="${COLORS.error}" stroke-width="1.5"`,
  );
  // Hatched the other way, so that an overlap is told apart in a black and white print too
  body += path(
    overlaps.map((r) => hatchPath(toPaper(r), true)).join(''),
    `stroke="${COLORS.error}" stroke-width="1" fill="none"`,
  );
  body += path(rectPath(frame), `fill="none" stroke="${INK}" stroke-width="1"`);
  // Over everything, so that no slice hides the number of another
  body += marks.map((mark) => mark.svg).join('');

  const size = `width="${num(box.w)}" height="${num(box.h)}" viewBox="0 0 ${num(box.w)} ${num(box.h)}"`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${body}</svg>`, box, wordsDropped, numbersDropped };
}
