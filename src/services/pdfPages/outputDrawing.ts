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
import { COLORS, contain, fitText, singleLine, type Box, type Measure } from './sheet';

const INK = '#111827';
const GRID = '#6b7280';
const HATCH = '#d1d5db';
const HATCH_STEP = 8;
/** Panels smaller than this on paper get no grid: their lines would run into each other. */
const GRID_MIN = 4;
const LABEL_SIZE = 11;
const TOP_SIZE = 10;
const TOP_WORDS = 'screen top';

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

const num = (value: number): string => `${+value.toFixed(2)}`;

const escapeXml = (text: string): string =>
  singleLine(text)
    .replace(/\p{Cc}/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const rectPath = (r: Rect): string => `M${num(r.x)} ${num(r.y)}h${num(r.width)}v${num(r.height)}h${num(-r.width)}z`;

const path = (d: string, attributes: string): string => (d ? `<path d="${d}" ${attributes}/>` : '');

/** Lines at 45 degrees across the rectangle, ending at its sides (pdfmake knows no clipping). */
function hatchPath({ x, y, width, height }: Rect): string {
  let d = '';
  const step = HATCH_STEP * Math.SQRT2;
  for (let at = step / 2; at < width + height; at += step) {
    // The line x + y = at, from its left or bottom end to its top or right one
    const x1 = Math.max(0, at - height);
    const x2 = Math.min(width, at);
    d += `M${num(x + x1)} ${num(y + at - x1)}L${num(x + x2)} ${num(y + at - x2)}`;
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

const text = (x: number, y: number, value: string, size: number, extra = ''): string =>
  `<text x="${num(x)}" y="${num(y)}" font-family="Roboto" font-size="${num(size)}" fill="${INK}" text-anchor="middle" ${extra}>${escapeXml(value)}</text>`;

/** The thick line along the side where the top of the screen ended up, with its words where there is room. */
function screenTop(measure: Measure, r: Rect, side: 'top' | 'right' | 'bottom' | 'left'): string {
  const upright = side === 'top' || side === 'bottom';
  const along = upright ? r.width : r.height;
  const across = upright ? r.height : r.width;
  if (along < 8 || across < 8) return '';
  const near = { top: r.y + 2, bottom: r.y + r.height - 2, left: r.x + 2, right: r.x + r.width - 2 }[side];
  const line = upright
    ? `M${num(r.x + 2)} ${num(near)}H${num(r.x + r.width - 2)}`
    : `M${num(near)} ${num(r.y + 2)}V${num(r.y + r.height - 2)}`;
  let out = path(line, `stroke="${INK}" stroke-width="3.5" fill="none"`);
  // The words stay clear of the label in the middle
  if (along < measure(TOP_WORDS, TOP_SIZE, false) + 8 || across < 62) return out;
  if (upright) {
    out += text(r.x + r.width / 2, side === 'top' ? r.y + 13 : r.y + r.height - 7, TOP_WORDS, TOP_SIZE);
  } else {
    const x = side === 'right' ? r.x + r.width - 13 : r.x + 13;
    const turn = side === 'right' ? 90 : -90;
    out += `<g transform="translate(${num(x)} ${num(r.y + r.height / 2)}) rotate(${turn})">${text(0, 0, TOP_WORDS, TOP_SIZE)}</g>`;
  }
  return out;
}

/** The number of the table and the screen name in a white box in the middle; less of it in a small slice. */
function label(measure: Measure, r: Rect, no: number, name: string): string {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  if (r.width < 30 || r.height < 18) {
    if (r.width < 8 || r.height < 8) return '';
    return text(cx, cy + 3, `${no}`, 8, 'font-weight="bold"');
  }
  const two = r.height >= 36;
  const max = r.width - 12;
  const fitted = fitText(measure, singleLine(two ? name : `${no} ${name}`), max, LABEL_SIZE, true, 8);
  const textW = Math.max(measure(fitted.text, fitted.size, true), measure(`${no}`, LABEL_SIZE, true));
  const w = Math.min(r.width - 4, textW + 14);
  const h = two ? 32 : 16;
  const box = `<rect x="${num(cx - w / 2)}" y="${num(cy - h / 2)}" width="${num(w)}" height="${h}" fill="#ffffff" stroke="${INK}" stroke-width="1"/>`;
  const bold = 'font-weight="bold"';
  return two
    ? box + text(cx, cy - 2, `${no}`, LABEL_SIZE, bold) + text(cx, cy + 11, fitted.text, fitted.size, bold)
    : box + text(cx, cy + 3.8, fitted.text, fitted.size, bold);
}

/** The SVG and where it goes: the output, with what sticks out of it, as large as `slot` takes it. */
export function getOutputDrawing(
  measure: Measure,
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  slot: Box,
): { svg: string; box: Box } {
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

  let body = path(hatchPath(frame), `stroke="${HATCH}" stroke-width="1.5" fill="none"`);
  for (const slice of placed) {
    const { runs, panels } = panelRects(slice);
    const tint = lighten(THEMES[slice.pattern.colorTheme].main, 0.8);
    body += path(runs.map((r) => rectPath(toPaper(r))).join(''), `fill="${tint}"`);
    if (Math.min(slice.pattern.panelResX, slice.pattern.panelResY) * scale >= GRID_MIN) {
      body += path(panels.map((r) => rectPath(toPaper(r))).join(''), `fill="none" stroke="${GRID}" stroke-width="0.5"`);
    }
    body += path(rectPath(toPaper(slice.rect)), `fill="none" stroke="${INK}" stroke-width="1.5"`);
    body += screenTop(measure, toPaper(slice.rect), getScreenTopSide(slice.slice.rotation));
  }

  const wrong = [
    ...getOverlapRects(placed.map((p) => p.rect)),
    ...placed.flatMap((p) => getOutsideRects(p.rect, output)),
  ];
  body += path(
    wrong.map((r) => rectPath(toPaper(r))).join(''),
    `fill="${COLORS.error}" fill-opacity="0.2" stroke="${COLORS.error}" stroke-width="1.5"`,
  );
  body += path(rectPath(frame), `fill="none" stroke="${INK}" stroke-width="1"`);
  placed.forEach((p, i) => {
    body += label(measure, toPaper(p.rect), i + 1, getScreenLabel(p.pattern));
  });

  const size = `width="${num(box.w)}" height="${num(box.h)}" viewBox="0 0 ${num(box.w)} ${num(box.h)}"`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${body}</svg>`, box };
}
