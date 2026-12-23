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
  type Box,
  type Measure,
  type PageItem,
  type Sheet,
} from './sheet';

const PICTURE_GAP = 10;

/**
 * Places pictures of the given aspect ratios (width / height) in rows, keeping their order: of every split
 * into rows, the one with the largest total picture area wins. Nothing is cropped.
 */
export function arrangePictures(box: Box, aspects: readonly number[], gap: number): Box[] {
  const n = aspects.length;
  if (n === 0) return [];
  let best: { area: number; rows: number[][]; heights: number[] } | null = null;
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
    const area = rows.reduce((total, row, j) => total + sum(row) * (heights[j]! * scale) ** 2, 0);
    if (!best || area > best.area) best = { area, rows, heights: heights.map((h) => h * scale) };
  }
  const { rows, heights } = best!;
  const out: Box[] = [];
  const used = heights.reduce((a, b) => a + b, 0) + gap * (rows.length - 1);
  let y = box.y + (box.h - used) / 2;
  rows.forEach((row, j) => {
    const h = heights[j]!;
    const width = row.reduce((total, i) => total + aspects[i]! * h, 0) + gap * (row.length - 1);
    let x = box.x + (box.w - width) / 2;
    for (const i of row) {
      out[i] = { x, y, w: aspects[i]! * h, h };
      x += aspects[i]! * h + gap;
    }
    y += h + gap;
  });
  return out;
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

  const items = textItem(measure, AREA.x, AREA.y + 40, meta.projectName, 44, { bold: true, max: AREA.w, min: 22 });
  let y = AREA.y + 64;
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
