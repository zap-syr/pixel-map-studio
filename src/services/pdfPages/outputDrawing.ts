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
/** What the words along a side take, measured from that side. */
const WORDS_BAND = 20;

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

const text = (x: number, y: number, value: string, size: number, extra = ''): string =>
  `<text x="${num(x)}" y="${num(y)}" font-family="Roboto" font-size="${num(size)}" fill="${INK}" text-anchor="middle" ${extra}>${escapeXml(value)}</text>`;

type Side = 'top' | 'right' | 'bottom' | 'left';

const isLevel = (side: Side): boolean => side === 'top' || side === 'bottom';

/** The thick line along the side where the top of the screen ended up, on every slice however small. */
function topEdge(r: Rect, side: Side): string {
  const level = isLevel(side);
  const across = level ? r.height : r.width;
  const end = Math.min(2, (level ? r.width : r.height) / 4);
  const inset = Math.min(2, across / 4);
  const near = { top: r.y + inset, bottom: r.y + r.height - inset, left: r.x + inset, right: r.x + r.width - inset }[side];
  const line = level
    ? `M${num(r.x + end)} ${num(near)}H${num(r.x + r.width - end)}`
    : `M${num(near)} ${num(r.y + end)}V${num(r.y + r.height - end)}`;
  return path(line, `stroke="${INK}" stroke-width="${num(Math.min(3.5, across / 2))}" fill="none"`);
}

const hasRoomForWords = (measure: Measure, r: Rect, side: Side): boolean =>
  (isLevel(side) ? r.width : r.height) >= measure(TOP_WORDS, TOP_SIZE, false) + 8 &&
  (isLevel(side) ? r.height : r.width) >= 62;

function topWords(r: Rect, side: Side): string {
  if (isLevel(side)) {
    return text(r.x + r.width / 2, side === 'top' ? r.y + 13 : r.y + r.height - 7, TOP_WORDS, TOP_SIZE);
  }
  const x = side === 'right' ? r.x + r.width - 13 : r.x + 13;
  const turn = side === 'right' ? 90 : -90;
  return `<g transform="translate(${num(x)} ${num(r.y + r.height / 2)}) rotate(${turn})">${text(0, 0, TOP_WORDS, TOP_SIZE)}</g>`;
}

const whiteBox = (x: number, y: number, width: number, height: number): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="#ffffff" stroke="${INK}" stroke-width="1"/>`;

const BOLD = 'font-weight="bold"';

/** Of a slice too small to hold it, the number stands next to it, on the first side with room in the drawing. */
function numberBeside(r: Rect, value: string, width: number, drawing: Box): string {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const at =
    r.x + r.width + 3 + width <= drawing.w
      ? { x: r.x + r.width + 3 + width / 2, y: cy }
      : r.x - 3 - width >= 0
        ? { x: r.x - 3 - width / 2, y: cy }
        : { x: cx, y: r.y + r.height + 12 <= drawing.h ? r.y + r.height + 7 : r.y - 7 };
  return whiteBox(at.x - width / 2 - 1, at.y - 5, width + 2, 10) + text(at.x, at.y + 3, value, 8, BOLD);
}

/**
 * The number of the table and the screen name in a white box in the middle; less of it in a small slice. Without
 * a name it is the number alone. `width` is what it covers of the slice.
 */
function sliceLabel(
  measure: Measure,
  r: Rect,
  no: number,
  name: string | null,
  drawing: Box,
): { svg: string; width: number } {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const number = `${no}`;
  const numberW = measure(number, 8, true);
  if (r.width < numberW + 2 || r.height < 9) return { svg: numberBeside(r, number, numberW, drawing), width: 0 };
  if (r.width < 30 || r.height < 18) return { svg: text(cx, cy + 3, number, 8, BOLD), width: numberW };
  if (name === null) {
    const width = measure(number, LABEL_SIZE, true) + 14;
    return { svg: whiteBox(cx - width / 2, cy - 8, width, 16) + text(cx, cy + 3.8, number, LABEL_SIZE, BOLD), width };
  }
  const two = r.height >= 36;
  const fitted = fitText(measure, singleLine(two ? name : `${no} ${name}`), r.width - 12, LABEL_SIZE, true, 8);
  const textW = Math.max(measure(fitted.text, fitted.size, true), measure(number, LABEL_SIZE, true));
  const width = Math.min(r.width - 4, textW + 14);
  const height = two ? 32 : 16;
  const lines = two
    ? text(cx, cy - 2, number, LABEL_SIZE, BOLD) + text(cx, cy + 11, fitted.text, fitted.size, BOLD)
    : text(cx, cy + 3.8, fitted.text, fitted.size, BOLD);
  return { svg: whiteBox(cx - width / 2, cy - height / 2, width, height) + lines, width };
}

/**
 * The SVG and where it goes: the output, with what sticks out of it, as large as `slot` takes it. `wordsDropped`
 * says that a slice has its thick edge without the words.
 */
export function getOutputDrawing(
  measure: Measure,
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  slot: Box,
): { svg: string; box: Box; wordsDropped: boolean } {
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
  // Over everything, so that no slice hides the number of another
  let labels = '';
  let wordsDropped = false;
  placed.forEach((slice, i) => {
    const { runs, panels } = panelRects(slice);
    const tint = lighten(THEMES[slice.pattern.colorTheme].main, 0.8);
    body += path(runs.map((r) => rectPath(toPaper(r))).join(''), `fill="${tint}"`);
    if (Math.min(slice.pattern.panelResX, slice.pattern.panelResY) * scale >= GRID_MIN) {
      body += path(panels.map((r) => rectPath(toPaper(r))).join(''), `fill="none" stroke="${GRID}" stroke-width="0.5"`);
    }
    const r = toPaper(slice.rect);
    body += path(rectPath(r), `fill="none" stroke="${INK}" stroke-width="1.5"`);

    const side = getScreenTopSide(slice.slice.rotation);
    const name = getScreenLabel(slice.pattern);
    let words = hasRoomForWords(measure, r, side);
    let label = sliceLabel(measure, r, i + 1, name, box);
    // Words along an upright side and the label share the middle: first the name goes, then the words
    const free = r.width - 2 * WORDS_BAND;
    if (words && !isLevel(side) && label.width > free) {
      const short = sliceLabel(measure, r, i + 1, null, box);
      if (short.width > free) words = false;
      else label = short;
    }
    body += topEdge(r, side);
    if (words) body += topWords(r, side);
    else wordsDropped = true;
    labels += label.svg;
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
  body += labels;

  const size = `width="${num(box.w)}" height="${num(box.h)}" viewBox="0 0 ${num(box.w)} ${num(box.h)}"`;
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${body}</svg>`, box, wordsDropped };
}
