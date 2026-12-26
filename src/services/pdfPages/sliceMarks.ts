/**
 * What is written on the slices of an output drawing (pure, SVG): the thick edge where the top of a screen is with
 * its words, and the numbers and names. A number on the wrong slice is worse than none, so it stands inside its
 * slice, or beside it where nothing else is near, or nowhere.
 */
import { intersectRects } from '../../lib/outputMap/geometry';
import type { Rect } from '../../types/canvas';
import { fitText, singleLine, type Measure } from './sheet';

export const INK = '#111827';
const LABEL_SIZE = 11;
const TOP_SIZE = 10;
const TOP_WORDS = 'screen top';
/** A plain number shrinks until it fits. */
const NUMBER_SIZES = [8, 7, 6, 5];
/** The height of a digit as a share of the font size. */
const CAP = 0.75;
/** Kept free between a mark and other marks. */
const MARGIN = 1;
/** Kept free between a mark and the sides of its slice: little, the columns of a wall are narrow. */
const PADDING = 0.25;
/** A number beside its slice stands this close to it, and no other slice comes nearer than `CLEAR`. */
const GAP = 1.5;
const CLEAR = 3;
const BOLD = 'font-weight="bold"';

export type Side = 'top' | 'right' | 'bottom' | 'left';

export const num = (value: number): string => `${+value.toFixed(2)}`;

const escapeXml = (text: string): string =>
  singleLine(text)
    .replace(/\p{Cc}/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export const path = (d: string, attributes: string): string => (d ? `<path d="${d}" ${attributes}/>` : '');

const text = (x: number, y: number, value: string, size: number, extra = ''): string =>
  `<text x="${num(x)}" y="${num(y)}" font-family="Roboto" font-size="${num(size)}" fill="${INK}" text-anchor="middle" ${extra}>${escapeXml(value)}</text>`;

const whiteGround = ({ x, y, width, height }: Rect, more = ''): string =>
  `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="#ffffff"${more}/>`;

const whiteBox = (box: Rect): string => whiteGround(box, ` stroke="${INK}" stroke-width="1"`);

const isLevel = (side: Side): boolean => side === 'top' || side === 'bottom';

/**
 * The thick line along the side where the top of the screen ended up: its place and width. Thinner on a small
 * slice, to leave room for the number, but never thinner than the outline.
 */
function edge(r: Rect, side: Side): { inset: number; width: number } {
  const across = isLevel(side) ? r.height : r.width;
  return { inset: Math.min(2, across / 8), width: Math.max(Math.min(2, across / 2), Math.min(3.5, across / 4)) };
}

function topEdge(r: Rect, side: Side): string {
  const { inset, width } = edge(r, side);
  const end = Math.min(2, (isLevel(side) ? r.width : r.height) / 4);
  const near = { top: r.y + inset, bottom: r.y + r.height - inset, left: r.x + inset, right: r.x + r.width - inset }[side];
  const line = isLevel(side)
    ? `M${num(r.x + end)} ${num(near)}H${num(r.x + r.width - end)}`
    : `M${num(near)} ${num(r.y + end)}V${num(r.y + r.height - end)}`;
  return path(line, `stroke="${INK}" stroke-width="${num(width)}" fill="none"`);
}

/** Where the words along the side stand, or null when the slice has no room for them. */
function wordsBox(measure: Measure, r: Rect, side: Side): Rect | null {
  const long = measure(TOP_WORDS, TOP_SIZE, false);
  if ((isLevel(side) ? r.width : r.height) < long + 8 || (isLevel(side) ? r.height : r.width) < 62) return null;
  if (isLevel(side)) {
    const baseline = side === 'top' ? r.y + 13 : r.y + r.height - 7;
    return { x: r.x + (r.width - long) / 2, y: baseline - 8, width: long, height: 10.5 };
  }
  const x = side === 'right' ? r.x + r.width - 15.5 : r.x + 5;
  return { x, y: r.y + (r.height - long) / 2, width: 10.5, height: long };
}

function topWords(r: Rect, side: Side): string {
  if (isLevel(side)) {
    return text(r.x + r.width / 2, side === 'top' ? r.y + 13 : r.y + r.height - 7, TOP_WORDS, TOP_SIZE);
  }
  const x = side === 'right' ? r.x + r.width - 13 : r.x + 13;
  const turn = side === 'right' ? 90 : -90;
  return `<g transform="translate(${num(x)} ${num(r.y + r.height / 2)}) rotate(${turn})">${text(0, 0, TOP_WORDS, TOP_SIZE)}</g>`;
}

/** True when the two share some area or, with `by`, are nearer to each other than that. */
export const isNear = (a: Rect, b: Rect, by = 0): boolean =>
  a.x < b.x + b.width + by && b.x < a.x + a.width + by && a.y < b.y + b.height + by && b.y < a.y + a.height + by;

/** The part of a slice a mark may use: clear of its sides and of its thick edge. */
function usable(r: Rect, side: Side): Rect {
  const { inset, width } = edge(r, side);
  const pad = (at: Side) => (at === side ? Math.max(PADDING, inset + width / 2) : PADDING);
  return {
    x: r.x + pad('left'),
    y: r.y + pad('top'),
    width: r.width - pad('left') - pad('right'),
    height: r.height - pad('top') - pad('bottom'),
  };
}

/** Places for a box of this size in `area`: the middle of the slice first, then along the sides and the corners. */
function spots(area: Rect, r: Rect, width: number, height: number): Rect[] {
  if (width > area.width || height > area.height) return [];
  const right = area.x + area.width - width;
  const bottom = area.y + area.height - height;
  const cx = Math.min(right, Math.max(area.x, r.x + (r.width - width) / 2));
  const cy = Math.min(bottom, Math.max(area.y, r.y + (r.height - height) / 2));
  const xs = [cx, cx, cx, area.x, right, area.x, right, area.x, right];
  const ys = [cy, area.y, bottom, cy, cy, area.y, area.y, bottom, bottom];
  return xs.map((x, i) => ({ x, y: ys[i]!, width, height }));
}

interface Form {
  width: number;
  height: number;
  draw: (box: Rect) => string;
}

/** What can stand inside a slice, the most telling first: number and name, the number in a box, the number. */
function forms(measure: Measure, number: string, name: string, r: Rect, area: Rect): Form[] {
  const list: Form[] = [];
  if (r.width >= 30 && r.height >= 18) {
    const named = (two: boolean): Form => {
      const value = singleLine(two ? name : `${number} ${name}`);
      const fitted = fitText(measure, value, area.width - 8, LABEL_SIZE, true, 8);
      const textWidth = Math.max(measure(fitted.text, fitted.size, true), measure(number, LABEL_SIZE, true));
      return {
        width: Math.min(area.width, textWidth + 14),
        height: two ? 32 : 16,
        draw: (box) => {
          const x = box.x + box.width / 2;
          const y = box.y + box.height / 2;
          const lines = two
            ? text(x, y - 2, number, LABEL_SIZE, BOLD) + text(x, y + 11, fitted.text, fitted.size, BOLD)
            : text(x, y + 3.8, fitted.text, fitted.size, BOLD);
          return whiteBox(box) + lines;
        },
      };
    };
    if (r.height >= 36) list.push(named(true));
    list.push(named(false), {
      width: measure(number, LABEL_SIZE, true) + 14,
      height: 16,
      draw: (box) => whiteBox(box) + text(box.x + box.width / 2, box.y + 11.8, number, LABEL_SIZE, BOLD),
    });
  }
  for (const size of NUMBER_SIZES) {
    list.push({
      width: measure(number, size, true),
      height: size * CAP,
      draw: (box) => text(box.x + box.width / 2, box.y + box.height, number, size, BOLD),
    });
  }
  return list;
}

export interface MarkedSlice {
  /** On paper. */
  rect: Rect;
  /** Where the top of the screen is. */
  side: Side;
  name: string;
}

export interface SliceMark {
  /** Which slice, from 0. */
  slice: number;
  /** What it covers. */
  box: Rect;
  svg: string;
}

export interface SliceMarks {
  /** The thick edge of every slice with its words, drawn with the slice. */
  edges: string[];
  /** The numbers and labels, drawn over everything. */
  marks: SliceMark[];
  /** Where the words that are drawn stand. */
  words: Rect[];
  wordsDropped: boolean;
  numbersDropped: boolean;
}

/** `drawing` is the size of the whole drawing: no mark leaves it. */
export function markSlices(
  measure: Measure,
  slices: readonly MarkedSlice[],
  drawing: { w: number; h: number },
): SliceMarks {
  const words: Array<Rect | null> = [];
  for (const { rect, side } of slices) {
    const box = wordsBox(measure, rect, side);
    words.push(box && !words.some((other) => other && isNear(box, other)) ? box : null);
  }
  const marks: Array<SliceMark | null> = slices.map(() => null);
  const isTaken = (box: Rect) =>
    marks.some((mark) => mark && isNear(box, mark.box, MARGIN)) ||
    words.some((other) => other && isNear(box, other, MARGIN));

  const size = (i: number) => slices[i]!.rect.width * slices[i]!.rect.height;

  /** `exclusive` asks for a place that is in no other slice, so that it cannot be read as one of that. */
  const inside = (i: number, exclusive: boolean): SliceMark | null => {
    const { rect, side, name } = slices[i]!;
    const area = usable(rect, side);
    for (const form of forms(measure, `${i + 1}`, name, rect, area)) {
      for (const box of spots(area, rect, form.width, form.height)) {
        const under = slices.flatMap((o, j) => (j !== i && isNear(box, o.rect) ? [j] : []));
        const shared = under.length > 0;
        // On a smaller slice that has no number, it would be read as the number of that one
        const misread = under.some((j) => !marks[j] && size(j) < size(i));
        if (isTaken(box) || misread || (exclusive && shared)) continue;
        // On another slice too, the mark goes on white: the edge or the hatching there would swallow a number
        return { slice: i, box, svg: (shared ? whiteGround(box) : '') + form.draw(box) };
      }
    }
    return null;
  };

  const beside = (i: number): SliceMark | null => {
    const r = slices[i]!.rect;
    const number = `${i + 1}`;
    for (const fontSize of NUMBER_SIZES) {
      const width = measure(number, fontSize, true) + 2;
      const height = fontSize * CAP + 2;
      // Centered on the slice, moved along it where the drawing ends
      const x = Math.max(0, Math.min(drawing.w - width, r.x + (r.width - width) / 2));
      const y = Math.max(0, Math.min(drawing.h - height, r.y + (r.height - height) / 2));
      const places = [
        { x: r.x + r.width + GAP, y },
        { x: r.x - GAP - width, y },
        { x, y: r.y + r.height + GAP },
        { x, y: r.y - GAP - height },
      ];
      for (const place of places) {
        const box = { ...place, width, height };
        const out = box.x < 0 || box.y < 0 || box.x + width > drawing.w || box.y + height > drawing.h;
        // A slice on top of this one is at the same place: it need not keep its distance, only stay uncovered
        const near = slices.some((o, j) => j !== i && isNear(box, o.rect, intersectRects(r, o.rect) ? 0 : CLEAR));
        if (out || near || isTaken(box)) continue;
        const value = text(box.x + width / 2, box.y + height - 1, number, fontSize, BOLD);
        return { slice: i, box, svg: whiteBox(box) + value };
      }
    }
    return null;
  };

  // The smallest first: they have the fewest places
  const order = slices.map((_, i) => i).sort((a, b) => size(a) - size(b) || a - b);
  for (const i of order) {
    const place = () => inside(i, true) ?? inside(i, false);
    marks[i] = place();
    if (marks[i]) continue;
    // Words on this slice, its own or of one stacked on it, give way to its number
    const before = [...words];
    words.forEach((box, j) => {
      if (box && isNear(box, slices[i]!.rect)) words[j] = null;
    });
    marks[i] = place();
    if (!marks[i]) words.splice(0, words.length, ...before);
  }
  for (const i of order) marks[i] ??= beside(i);

  return {
    edges: slices.map(({ rect, side }, i) => topEdge(rect, side) + (words[i] ? topWords(rect, side) : '')),
    marks: marks.filter((mark) => mark !== null),
    words: words.filter((box) => box !== null),
    wordsDropped: words.includes(null),
    numbersDropped: marks.includes(null),
  };
}
