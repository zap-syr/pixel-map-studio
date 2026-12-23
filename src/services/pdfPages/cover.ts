/** The cover page: a title page with up to four pictures, or one picture over the whole sheet (pure). */
import type { CoverPicture, PdfCoverKind, PdfProjectMetadata } from '../../types/pdf';
import {
  AREA,
  COLORS,
  PAGE_H,
  PAGE_W,
  formatPrintDate,
  singleLine,
  textItem,
  wrapText,
  type Box,
  type Measure,
  type PageItem,
  type Sheet,
} from './sheet';

const PICTURE_GAP = 10;

/** The short side from which a picture can still be made out, in points. */
const LEGIBLE_SIDE = 60;

/** Every split of the pictures into rows, in order, each row as wide as the box and all scaled to fit it. */
function rowLayouts(box: Box, aspects: readonly number[], gap: number): Box[][] {
  const n = aspects.length;
  const layouts: Box[][] = [];
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const rows: number[][] = [[0]];
    for (let i = 1; i < n; i++) {
      if (mask & (1 << (i - 1))) rows.push([i]);
      else rows[rows.length - 1]!.push(i);
    }
    const sum = (row: number[]) => row.reduce((total, i) => total + aspects[i]!, 0);
    const heights = rows.map((row) => (box.w - gap * (row.length - 1)) / sum(row));
    const free = box.h - gap * (rows.length - 1);
    const scale = Math.min(1, free / heights.reduce((a, b) => a + b, 0));
    const out: Box[] = [];
    let y = box.y + (free - heights.reduce((a, b) => a + b, 0) * scale) / 2;
    rows.forEach((row, j) => {
      const h = heights[j]! * scale;
      let x = box.x + (box.w - sum(row) * h - gap * (row.length - 1)) / 2;
      for (const i of row) {
        out[i] = { x, y, w: aspects[i]! * h, h };
        x += aspects[i]! * h + gap;
      }
      y += h + gap;
    });
    layouts.push(out);
  }
  return layouts;
}

/**
 * All pictures side by side, each with a size of its own: first every short side gets as long as all of them
 * can have, then the rest of the width goes to the narrowest pictures.
 */
function strip(box: Box, aspects: readonly number[], gap: number): Box[] {
  const free = box.w - gap * (aspects.length - 1);
  // Width of each picture per point of its short side
  const units = aspects.map((a) => Math.max(a, 1));
  const widest = aspects.map((a) => box.h * a);
  const side = Math.min(
    LEGIBLE_SIDE,
    free / units.reduce((a, b) => a + b, 0),
    ...widest.map((w, i) => w / units[i]!),
  );
  const widths = (level: number) => units.map((u, i) => Math.min(widest[i]!, Math.max(side * u, level)));
  let low = 0;
  let high = free;
  for (let step = 0; step < 40; step++) {
    const level = (low + high) / 2;
    if (widths(level).reduce((a, b) => a + b, 0) > free) high = level;
    else low = level;
  }
  const chosen = widths(low);
  let x = box.x + (free - chosen.reduce((a, b) => a + b, 0)) / 2;
  return chosen.map((w, i) => {
    const h = w / aspects[i]!;
    const placed = { x, y: box.y + (box.h - h) / 2, w, h };
    x += w + gap;
    return placed;
  });
}

/** The strip from top to bottom: a row in the box turned on its side. */
function column(box: Box, aspects: readonly number[], gap: number): Box[] {
  const turn = (b: Box): Box => ({ x: b.y, y: b.x, w: b.h, h: b.w });
  return strip(turn(box), aspects.map((a) => 1 / a), gap).map(turn);
}

const shortestSide = (layout: readonly Box[]) => Math.min(...layout.map((b) => Math.min(b.w, b.h)));
const totalArea = (layout: readonly Box[]) => layout.reduce((total, b) => total + b.w * b.h, 0);

/** Of the layouts that keep every picture at least `side` wide and high, the one with the most picture area. */
function largest(layouts: readonly Box[][], side: number): Box[] | undefined {
  return layouts
    .filter((layout) => shortestSide(layout) >= side - 0.01)
    .sort((a, b) => totalArea(b) - totalArea(a))[0];
}

/**
 * Places pictures of the given aspect ratios (width / height), keeping their order and cropping nothing: rows
 * with the largest total picture area. When every such layout makes one of them too small to see (a very wide
 * next to a very tall one), a single row or column with sizes of their own is tried too and the smallest
 * picture is made as large as possible.
 */
export function arrangePictures(box: Box, aspects: readonly number[], gap: number): Box[] {
  if (aspects.length === 0) return [];
  const rows = rowLayouts(box, aspects, gap);
  const legible = largest(rows, LEGIBLE_SIDE);
  if (legible) return legible;
  const all = [...rows, strip(box, aspects, gap), column(box, aspects, gap)];
  const reachable = Math.min(LEGIBLE_SIDE, Math.max(...all.map(shortestSide)));
  return largest(all, reachable)!;
}

export const coverImageKey = (id: string): string => `cover:${id}`;

function fullPage(measure: Measure, picture: CoverPicture | undefined): Sheet {
  const box = { x: 0, y: 0, w: PAGE_W, h: PAGE_H };
  const items: PageItem[] = picture
    ? [{ kind: 'image', key: coverImageKey(picture.id), box, cover: true }]
    : [
        { kind: 'rect', box, fill: COLORS.placeholder },
        ...textItem(measure, PAGE_W / 2, PAGE_H / 2, 'Add a picture for the full page cover', 14, {
          color: COLORS.muted,
          align: 'center',
        }),
      ];
  return { title: 'Cover', items, framed: false };
}

export function coverSheet(
  measure: Measure,
  kind: PdfCoverKind,
  pictures: readonly CoverPicture[],
  meta: PdfProjectMetadata,
): Sheet {
  if (kind === 'full') return fullPage(measure, pictures[0]);

  // One line, shrinking down to half the size; a name still too long then takes a second line
  const name = singleLine(meta.projectName);
  const [first = '', ...rest] =
    measure(name, 22, true) > AREA.w ? wrapText(measure, name, AREA.w, 22, true) : [name];
  const items = textItem(measure, AREA.x, AREA.y + 40, first, 44, { bold: true, max: AREA.w, min: 22 });
  items.push(...textItem(measure, AREA.x, AREA.y + 66, rest.join(' '), 22, { bold: true, max: AREA.w }));
  let y = AREA.y + 64 + (rest.length > 0 ? 26 : 0);
  const who = [meta.client, meta.venue ?? ''].map(singleLine).filter(Boolean).join(', ');
  if (who) {
    items.push(...textItem(measure, AREA.x, y, who, 16, { max: AREA.w, min: 11 }));
    y += 20;
  }
  const date = formatPrintDate(meta.date);
  if (date) {
    items.push(...textItem(measure, AREA.x, y, date, 13, { color: COLORS.muted }));
    y += 16;
  }
  const top = y + 4;
  const boxes = arrangePictures(
    { x: AREA.x, y: top, w: AREA.w, h: AREA.y + AREA.h - top },
    pictures.map((p) => p.width / p.height),
    PICTURE_GAP,
  );
  pictures.forEach((p, i) => items.push({ kind: 'image', key: coverImageKey(p.id), box: boxes[i]! }));
  return { title: 'Cover', items, framed: true };
}
