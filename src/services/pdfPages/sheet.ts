/**
 * The drawing model of the PDF pages (pure). Every page is a flat list of shapes, texts and images placed in
 * points of an A4 page; A3 is the same list scaled up when the document is written.
 */
import { ellipsize, longestFit } from '../../lib/projectorText';

export const PAGE_W = 841.89;
export const PAGE_H = 595.28;

/** Insets of the double border and the title strip at the bottom. */
export const OUTER_INSET = 14;
export const INNER_INSET = 20;
export const STRIP_H = 46;
export const STRIP_Y = PAGE_H - INNER_INSET - STRIP_H;
const PAD = 14;

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the content of a framed page goes. */
export const AREA: Box = {
  x: INNER_INSET + PAD,
  y: INNER_INSET + PAD,
  w: PAGE_W - 2 * (INNER_INSET + PAD),
  h: STRIP_Y - INNER_INSET - 2 * PAD,
};

export const COLORS = {
  text: '#111827',
  muted: '#6b7280',
  line: '#9ca3af',
  frame: '#374151',
  link: '#1d4ed8',
  head: '#e5e7eb',
  placeholder: '#f3f4f6',
  error: '#b91c1c',
} as const;

export type PageItem =
  | { kind: 'rect'; box: Box; fill?: string; stroke?: string; lineWidth?: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number; color: string }
  /** `y` is the baseline and `x` the left end of the text. */
  | { kind: 'text'; x: number; y: number; text: string; size: number; bold: boolean; color: string; link?: string }
  /** A vector drawing, stretched to the box. */
  | { kind: 'svg'; svg: string; box: Box }
  /** With `cover` the picture fills the box and is cropped around its center, otherwise it is stretched to it. */
  | { kind: 'image'; key: string; box: Box; cover?: boolean };

/** The title in the strip; a custom page may carry one of its own. */
export type SheetTitle = string;

export interface Sheet {
  title: SheetTitle;
  items: PageItem[];
  /** False for a full page picture, which has neither border nor title block. */
  framed: boolean;
  /** The custom page it shows, so that the preview can scroll to it. */
  pageId?: string;
  /** Data blocks of its pictures that did not fit, so that the editor can say so. */
  hiddenBlocks?: Record<string, number>;
}

/** Width of a text in points, as it is printed. */
export type Measure = (text: string, size: number, bold: boolean) => number;

export interface TextOptions {
  bold?: boolean;
  color?: string;
  /** Cut with "..." to this width, after shrinking down to `min`. */
  max?: number;
  min?: number;
  align?: 'left' | 'center' | 'right';
  link?: string;
}

/** Line breaks and tabs would start new lines in pdfmake. */
export const singleLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Shrinks down to `min`, then cuts with three points. */
export function fitText(
  measure: Measure,
  text: string,
  maxWidth: number,
  size: number,
  bold: boolean,
  min = size,
): { text: string; size: number } {
  let fitted = size;
  while (fitted > min && measure(text, fitted, bold) > maxWidth) fitted = Math.max(min, fitted - 0.5);
  return { text: ellipsize(text, maxWidth, (t) => measure(t, fitted, bold)), size: fitted };
}

/** Cut in the middle with three points: the start and the end of a name both stay. */
export function fitMiddle(measure: Measure, text: string, maxWidth: number, size: number, bold: boolean): string {
  if (measure(text, size, bold) <= maxWidth) return text;
  // By code points, so a pair of surrogates is never split
  const letters = Array.from(text);
  const cut = (count: number) =>
    `${letters.slice(0, Math.ceil(count / 2)).join('').trimEnd()}...` +
    letters.slice(letters.length - Math.floor(count / 2)).join('').trimStart();
  const count = longestFit(letters.length - 1, (n) => measure(cut(n), size, bold) <= maxWidth);
  return count > 1 ? cut(count) : ellipsize(text, maxWidth, (t) => measure(t, size, bold));
}

/** Lines no wider than `maxWidth`; keeps the line breaks of the text and cuts words longer than a line. */
export function wrapText(measure: Measure, text: string, maxWidth: number, size: number, bold: boolean): string[] {
  const fits = (t: string) => measure(t, size, bold) <= maxWidth;
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (fits(next)) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = word;
      if (fits(line)) continue;
      // By code points, so a pair of surrogates is never split
      const letters = Array.from(word);
      let start = 0;
      for (;;) {
        const piece = (count: number) => letters.slice(start, start + count).join('');
        const count = Math.max(1, longestFit(letters.length - start, (n) => fits(piece(n))));
        line = piece(count);
        start += count;
        if (start >= letters.length) break;
        lines.push(line);
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Text on the baseline `y`; `x` is its left end, center or right end by `align`. Empty texts add nothing. */
export function textItem(
  measure: Measure,
  x: number,
  y: number,
  value: string,
  size: number,
  { bold = false, color = COLORS.text, max, min, align = 'left', link }: TextOptions = {},
): PageItem[] {
  let text = singleLine(value);
  let fitted = size;
  if (max !== undefined) ({ text, size: fitted } = fitText(measure, text, max, size, bold, min));
  if (!text) return [];
  const width = align === 'left' ? 0 : measure(text, fitted, bold);
  const left = align === 'center' ? x - width / 2 : x - width;
  return [{ kind: 'text', x: left, y, text, size: fitted, bold, color, ...(link ? { link } : {}) }];
}

export const lineItem = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width = 0.6,
  color: string = COLORS.frame,
): PageItem => ({ kind: 'line', x1, y1, x2, y2, width, color });

/** The largest box of this aspect ratio (width / height) inside `box`, centered. */
export function contain(box: Box, aspect: number): Box {
  let w = box.w;
  let h = w / aspect;
  if (h > box.h) {
    h = box.h;
    w = h * aspect;
  }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-08-14" as "14 Aug 2026"; empty for anything else. */
export function formatPrintDate(iso: string): string {
  const match = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  return match && month ? `${Number(match[3])} ${month} ${match[1]}` : '';
}
