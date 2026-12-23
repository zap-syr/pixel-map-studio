/**
 * Placement of the TL labels in the canvas picture of the PDF (pure). The picture is printed much smaller than
 * the canvas, so these labels have a print size instead of following the screen they belong to.
 */
import type { Rect } from '../types/canvas';

export interface CanvasLabel {
  /** The dark box behind the text, in canvas px. */
  box: Rect;
  fontSize: number;
  text: string;
}

/** A label of a narrow screen shrinks down to this share of the wanted size. */
const MIN_SHARE = 0.6;

const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * `rects` are measured from the top left corner of the canvas. A label sits in the top left corner of its
 * screen. When it is wider than most of the screen it would hide the pattern: it goes to the left of the screen
 * if that space is empty, otherwise it shrinks towards the width of the screen.
 */
export function placeCanvasLabels(
  rects: readonly Rect[],
  texts: readonly string[],
  fontSize: number,
  /** Width of a text at a font size of 1. */
  widthPerPx: (text: string) => number,
): CanvasLabel[] {
  return rects.map((rect, i) => {
    const text = texts[i] ?? '';
    const boxOf = (size: number, x: number): Rect => ({
      x,
      y: rect.y,
      width: (widthPerPx(text) + 0.6) * size,
      height: size * 1.4,
    });
    const inside = boxOf(fontSize, rect.x);
    if (inside.width <= rect.width * MIN_SHARE) return { box: inside, fontSize, text };

    const left = boxOf(fontSize, rect.x - inside.width);
    if (left.x >= 0 && !rects.some((other) => overlaps(left, other))) return { box: left, fontSize, text };

    const fitted = Math.min(fontSize, Math.max(fontSize * MIN_SHARE, (fontSize * rect.width) / inside.width));
    return { box: boxOf(fitted, rect.x), fontSize: fitted, text };
  });
}
