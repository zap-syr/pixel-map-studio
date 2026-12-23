/** "Projection Surface": facts, the whole picture and, for a split surface, the projector table (pure). */
import type { SurfaceSpec } from '../pdfLayout';
import {
  AREA,
  COLORS,
  contain,
  fitText,
  singleLine,
  textItem,
  type Measure,
  type PageItem,
  type Sheet,
} from './sheet';
import { ROW_H, splitRows, tableItems } from './table';

const PICTURE_TOP = AREA.y + 70;
const GAP = 12;
/** The picture shrinks down to this share of the content height to keep the table on one page. */
const PICTURE_MIN = 0.3;
/** The share it gets when the table continues on the next page anyway. */
const PICTURE_SPLIT = 0.45;
const WIDTHS = [280, 150, 130, AREA.w - 560];

export interface SurfaceEntry {
  spec: SurfaceSpec;
  key: string;
  /** Width / height of the picture. */
  aspect: number;
}

/** `NAME - projectors` on one line, so that a continued page tells whose table it is. */
export function projectorsCaption(measure: Measure, name: string, continued: boolean): string {
  const suffix = continued ? ' - projectors (continued)' : ' - projectors';
  const room = AREA.w - 10 - measure(suffix, 8.5, true);
  return `${fitText(measure, singleLine(name), room, 8.5, true).text}${suffix}`;
}

function header(measure: Measure, spec: SurfaceSpec): PageItem[] {
  const split = spec.projectors;
  const facts: Array<[string, string]> = [
    ['Size', spec.size],
    ['Resolution', spec.resolution],
    ['Pixel size', spec.pixelSize],
  ];
  if (split) {
    facts.push(
      ['Projectors', split.grid],
      ['Overlap', split.overlap],
      ['Image per projector', split.imageSize],
      ['Throw ratio', split.throwRatio],
      ['Distance to the wall', split.distance],
    );
  }
  const valueSize = split ? 12 : 16;
  const labelSize = split ? 8.5 : 9.5;
  const valueY = AREA.y + (split ? 55 : 59);
  const items = textItem(measure, AREA.x, AREA.y + 20, spec.name, 20, { bold: true, max: AREA.w });
  const fact = (x: number, [label, value]: [string, string], max?: number) =>
    items.push(
      ...textItem(measure, x, AREA.y + 40, label, labelSize, { color: COLORS.muted, max }),
      ...textItem(measure, x, valueY, value, valueSize, { bold: true, max, min: 8 }),
    );

  if (!split) {
    facts.forEach((f, i) => fact(AREA.x + i * 170, f, 162));
    return items;
  }
  // Columns as wide as their content, the rest is shared as equal gaps
  const widths = facts.map(([label, value]) =>
    Math.max(measure(label, labelSize, false), measure(value, valueSize, true)),
  );
  const content = widths.reduce((a, b) => a + b, 0);
  const gap = Math.min(40, (AREA.w - content) / (facts.length - 1));
  let x = AREA.x;
  facts.forEach((f, i) => {
    fact(x, f);
    x += widths[i]! + gap;
  });
  return items;
}

export function surfaceSheets(measure: Measure, surface: SurfaceEntry): Sheet[] {
  const { spec, key, aspect } = surface;
  const items = header(measure, spec);
  const sheets: Sheet[] = [{ title: 'Projection Surface', items, framed: true }];
  const bottom = AREA.y + AREA.h;
  const split = spec.projectors;
  if (!split) {
    const slot = { x: AREA.x, y: PICTURE_TOP, w: AREA.w, h: bottom - PICTURE_TOP };
    items.push({ kind: 'image', key, box: contain(slot, aspect) });
    return sheets;
  }

  const head = ['Name', 'Resolution', 'Position (px)', split.seamTitle];
  const rows = split.rows.map((r) => [r.name, r.resolution, r.position, r.seam]);
  const natural = AREA.w / aspect;
  const rest = bottom - PICTURE_TOP - GAP - (rows.length + 2) * ROW_H;
  const fits = rest >= Math.min(AREA.h * PICTURE_MIN, natural);
  const height = Math.min(natural, fits ? rest : AREA.h * PICTURE_SPLIT);
  items.push({ kind: 'image', key, box: contain({ x: AREA.x, y: PICTURE_TOP, w: AREA.w, h: height }, aspect) });

  const tableY = PICTURE_TOP + height + GAP;
  // Every page of the table holds the caption and the header above its rows
  const chunks = splitRows(
    rows.length,
    fits ? rows.length : Math.floor((bottom - tableY) / ROW_H) - 2,
    Math.floor(AREA.h / ROW_H) - 2,
  );
  let start = 0;
  chunks.forEach((count, i) => {
    const part = rows.slice(start, start + count);
    const continued = start > 0;
    start += count;
    if (count === 0) return;
    const caption = projectorsCaption(measure, spec.name, continued);
    const table = tableItems(measure, AREA.x, i === 0 ? tableY : AREA.y, WIDTHS, head, part, caption);
    if (i === 0) items.push(...table);
    else sheets.push({ title: 'Projection Surface', items: table, framed: true });
  });
  return sheets;
}
