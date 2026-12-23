/** "Canvas Layout": the composed picture and the table of its screens (pure). */
import {
  AREA,
  COLORS,
  contain,
  singleLine,
  textItem,
  type Box,
  type Measure,
  type PageItem,
  type Sheet,
} from './sheet';
import { ROW_H, splitRows, tableItems } from './table';

const HEAD = ['Name', 'Position TL (px)', 'Screen resolution', 'Size', 'Panels (W x H)', 'Panel size', 'Panel resolution'];
const FIXED_WIDTHS = [130, 100, 126, 100, 92, 112];
const WIDTHS = [...FIXED_WIDTHS, AREA.w - FIXED_WIDTHS.reduce((a, b) => a + b, 0)];

const PICTURE_TOP = AREA.y + 36;
const GAP = 12;
/** The picture shrinks down to this share of the content height to keep the table on one page. */
const PICTURE_MIN = 0.3;
/** The share it gets when the table continues on the next page anyway. */
const PICTURE_SPLIT = 0.45;

/** Print size of the labels in the picture, in points of an A4 page. */
export const CANVAS_LABEL_PT = 8;

export interface CanvasPagePlan {
  picture: Box;
  tableY: number;
  /** Rows of the table on the first page and on the following ones. */
  chunks: number[];
}

/**
 * Where the picture and the table go. Only the numbers decide it, so the picture can be drawn with labels of
 * the right size before the document is laid out.
 */
export function planCanvasPage(aspect: number, rowCount: number): CanvasPagePlan {
  const bottom = AREA.y + AREA.h;
  const tableH = (rowCount + 1) * ROW_H;
  const natural = AREA.w / aspect;
  const rest = bottom - PICTURE_TOP - GAP - tableH;
  if (rest >= Math.min(AREA.h * PICTURE_MIN, natural)) {
    const tableY = bottom - tableH;
    const picture = contain({ x: AREA.x, y: PICTURE_TOP, w: AREA.w, h: rest }, aspect);
    return { picture, tableY, chunks: [rowCount] };
  }
  const height = Math.min(natural, AREA.h * PICTURE_SPLIT);
  const picture = contain({ x: AREA.x, y: PICTURE_TOP, w: AREA.w, h: height }, aspect);
  const tableY = PICTURE_TOP + height + GAP;
  const first = Math.floor((bottom - tableY) / ROW_H) - 1;
  // A following page holds the caption and the header above its rows
  return { picture, tableY, chunks: splitRows(rowCount, first, Math.floor(AREA.h / ROW_H) - 2) };
}

export interface CanvasEntry {
  name: string;
  key: string;
  width: number;
  height: number;
  /** One row per screen, in the order of the columns. */
  rows: string[][];
}

export function canvasSheets(measure: Measure, canvas: CanvasEntry): Sheet[] {
  const { picture, tableY, chunks } = planCanvasPage(canvas.width / canvas.height, canvas.rows.length);
  const name = singleLine(canvas.name) || 'Untitled';
  const total = `${canvas.width} x ${canvas.height} px`;
  const right = AREA.x + AREA.w;
  const totalW = Math.max(measure(total, 16, true), measure('Total resolution', 9.5, false));

  const first: PageItem[] = [
    ...textItem(measure, AREA.x, AREA.y + 20, name, 20, { bold: true, max: AREA.w - totalW - 24 }),
    ...textItem(measure, right, AREA.y + 9, 'Total resolution', 9.5, { color: COLORS.muted, align: 'right' }),
    ...textItem(measure, right, AREA.y + 27, total, 16, { bold: true, align: 'right' }),
    { kind: 'image', key: canvas.key, box: picture },
  ];

  const sheets: Sheet[] = [{ title: 'Canvas Layout', items: first, framed: true }];
  let start = 0;
  chunks.forEach((count, i) => {
    const rows = canvas.rows.slice(start, start + count);
    start += count;
    if (i === 0) {
      if (count > 0) first.push(...tableItems(measure, AREA.x, tableY, WIDTHS, HEAD, rows));
      return;
    }
    const suffix = ' - screens (continued)';
    const room = AREA.w - 10 - measure(suffix, 8.5, true);
    const shown = textItem(measure, 0, 0, name, 8.5, { bold: true, max: room })[0];
    const caption = `${shown?.kind === 'text' ? shown.text : ''}${suffix}`;
    sheets.push({
      title: 'Canvas Layout',
      items: tableItems(measure, AREA.x, AREA.y, WIDTHS, HEAD, rows, caption),
      framed: true,
    });
  });
  return sheets;
}
