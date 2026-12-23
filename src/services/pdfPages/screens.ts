/**
 * Pages with one to four pictures and the data above each of them: "Screen Details" and the custom pages
 * (pure).
 */
import type { ScreenSpec } from '../pdfLayout';
import {
  AREA,
  COLORS,
  contain,
  lineItem,
  singleLine,
  textItem,
  wrapText,
  type Box,
  type Measure,
  type PageItem,
  type Sheet,
  type SheetTitle,
} from './sheet';

export interface ScreenEntry {
  spec: ScreenSpec;
  key: string;
  /** Width / height of the picture. */
  aspect: number;
}

export interface PictureEntry {
  name: string;
  /** One data block each; `note` is a second, smaller line. */
  stats: ReadonlyArray<readonly [label: string, value: string, note?: string]>;
  key: string;
  /** Width / height of the picture. */
  aspect: number;
  /** A thin line around the picture, so that a white one is seen on the sheet. */
  outline?: boolean;
  /** There is no picture to print: its place is shown with this note. */
  missing?: string;
  /** Long names and values get fewer columns or a second line before they are cut. */
  wrap?: boolean;
}

/** Name, value and label size by pictures per page. */
const TYPE: Record<number, { name: number; value: number; label: number }> = {
  1: { name: 22, value: 16, label: 9.5 },
  2: { name: 17, value: 13, label: 9 },
  3: { name: 15, value: 12, label: 8.5 },
  4: { name: 14, value: 11.5, label: 8.5 },
};

const GAP = 14;
const SIDE_W = 232;
/** The share of its cell the data over a picture may take. */
const DATA_SHARE = 0.6;
/** The outline lies this far outside the picture: the shapes of a page are drawn below its pictures. */
const OUTLINE = 0.3;
/** Space between the columns of the data. */
const COLUMN_GAP = 6;
const RESOLUTION = 'Resolution';

/** `stack`: data over the picture. `side`: data in a column to the left of it. */
type Mode = 'stack' | 'side';

/** How many blocks a row takes: more than the usual when there are too many for the room, up to a limit. */
function fitColumns(count: number, width: number, mode: Mode, rows: number): number {
  const usual = mode === 'side' ? 2 : width >= 560 ? 5 : 3;
  const most = mode === 'side' ? 3 : Math.min(8, Math.max(usual, Math.floor(width / 72)));
  let cols = width >= 560 && mode === 'stack' ? Math.min(Math.max(count, usual), 7) : usual;
  while (cols < most && Math.ceil(count / cols) > rows) cols++;
  return cols;
}

/** A text on one line, or on two with `lines` = 2; what is beyond is cut when it is drawn. */
function splitText(measure: Measure, text: string, width: number, size: number, bold: boolean, lines: number): string[] {
  if (lines === 1) return [text];
  const [first = '', ...rest] = wrapText(measure, singleLine(text), width, size, bold);
  return rest.length > 0 ? [first, rest.join(' ')] : [first];
}

function dataBlock(measure: Measure, entry: PictureEntry, perPage: number, width: number, mode: Mode, maxH: number) {
  const type = TYPE[perPage] ?? TYPE[4]!;
  const count = entry.stats.length;
  // Label, value and the optional mm line; rows keep a gap below the mm line
  const noted = entry.stats.some((stat) => stat[2] !== undefined);
  const blockH = type.label * (noted ? 2.45 : 1.3) + type.value * 1.25;
  const nameH = type.name * 1.45;

  const rowsOf = (stats: PictureEntry['stats'], cols: number, lines: number) =>
    Array.from({ length: Math.ceil(stats.length / cols) }, (_, row) => {
      const cells = stats.slice(row * cols, (row + 1) * cols).map(([label, value, note]) => ({
        labels: splitText(measure, label, width / cols - COLUMN_GAP, type.label, false, lines),
        // A pixel size is read as one: it is never broken
        values: splitText(measure, value, width / cols - COLUMN_GAP, type.value, true, label === RESOLUTION ? 1 : lines),
        note,
      }));
      const labelExtra = (Math.max(...cells.map((c) => c.labels.length)) - 1) * type.label * 1.2;
      const valueExtra = (Math.max(...cells.map((c) => c.values.length)) - 1) * type.value * 1.2;
      return { cells, labelExtra, height: blockH + labelExtra + valueExtra };
    });

  /** The rows that fit and what they leave out. */
  const layout = (cols: number, lines: number) => {
    const rows = rowsOf(entry.stats, cols, lines);
    let taken = 1;
    let height = nameH + (rows[0]?.height ?? blockH);
    while (taken < rows.length && height + 6 + rows[taken]!.height <= maxH) height += 6 + rows[taken++]!.height;
    const shown = taken * cols;
    // What still does not fit is counted in the last block
    return { cols, lines, shown, hidden: count > shown ? count - shown + 1 : 0 };
  };

  const fits = (cols: number, lines: number) => {
    const max = width / cols - COLUMN_GAP;
    const short = (text: string, size: number, bold: boolean, most = lines) =>
      wrapText(measure, singleLine(text), max, size, bold).length <= most;
    return entry.stats.every(
      ([label, value]) =>
        short(label, type.label, false) && short(value, type.value, true, label === RESOLUTION ? 1 : lines),
    );
  };

  const rowsPlain = Math.max(1, Math.floor((maxH - nameH - blockH) / (blockH + 6)) + 1);
  const usual = fitColumns(count, width, mode, rowsPlain);
  const fewer = Array.from({ length: usual }, (_, i) => usual - i);
  const choose = () => {
    if (!entry.wrap || fits(usual, 1)) return layout(usual, 1);
    // Long texts: fewer columns while everything still fits, then a second line
    const one = fewer.find((cols) => fits(cols, 1) && layout(cols, 1).hidden === 0);
    if (one !== undefined) return layout(one, 1);
    return layout(fewer.find((cols) => fits(cols, 2)) ?? Math.min(usual, 2), 2);
  };
  const { cols, lines, shown, hidden } = choose();
  const stats: PictureEntry['stats'] = hidden
    ? [...entry.stats.slice(0, shown - 1), ['More fields', `+${hidden} more`]]
    : entry.stats;
  const rows = rowsOf(stats, cols, lines);
  const height = nameH + rows.reduce((total, row) => total + row.height, 0) + 6 * Math.max(0, rows.length - 1);

  const draw = (x: number, y: number): PageItem[] => {
    const items = textItem(measure, x, y + type.name, entry.name, type.name, { bold: true, max: width });
    const colW = width / cols;
    const max = colW - COLUMN_GAP;
    let cy = y + nameH;
    for (const row of rows) {
      row.cells.forEach(({ labels, values, note }, i) => {
        const cx = x + i * colW;
        labels.forEach((text, line) => {
          const at = cy + type.label + line * type.label * 1.2;
          items.push(...textItem(measure, cx, at, text, type.label, { color: COLORS.muted, max }));
        });
        const valueY = cy + type.label + row.labelExtra + type.value * 1.25;
        values.forEach((text, line) => {
          const at = valueY + line * type.value * 1.2;
          items.push(...textItem(measure, cx, at, text, type.value, { bold: true, max, min: 8 }));
        });
        items.push(
          ...textItem(measure, cx, valueY + type.label * 1.2, note ?? '', type.label, { color: COLORS.muted, max }),
        );
      });
      cy += row.height + 6;
    }
    return items;
  };
  return { height, hidden, draw };
}

function pictureItems(measure: Measure, entry: PictureEntry, box: Box): PageItem[] {
  const around: Box = { x: box.x - OUTLINE, y: box.y - OUTLINE, w: box.w + 2 * OUTLINE, h: box.h + 2 * OUTLINE };
  const items: PageItem[] = entry.outline
    ? [{ kind: 'rect', box: around, stroke: COLORS.line, lineWidth: 0.6 }]
    : [];
  if (!entry.missing) return [...items, { kind: 'image', key: entry.key, box }];
  return [
    { kind: 'rect', box, fill: COLORS.placeholder },
    ...items,
    ...textItem(measure, box.x + box.w / 2, box.y + box.h / 2 + 4, entry.missing, 11, {
      color: COLORS.muted,
      align: 'center',
      max: box.w - 8,
      min: 6,
    }),
  ];
}

function pictureCell(measure: Measure, cell: Box, entry: PictureEntry, perPage: number, mode: Mode) {
  const width = mode === 'side' ? SIDE_W : cell.w;
  const maxH = mode === 'side' ? cell.h : cell.h * DATA_SHARE;
  const block = dataBlock(measure, entry, perPage, width, mode, maxH);
  const top = mode === 'side' ? cell.y + Math.max(0, (cell.h - block.height) / 2) : cell.y;
  const slot: Box =
    mode === 'side'
      ? { x: cell.x + SIDE_W + 12, y: cell.y, w: cell.w - SIDE_W - 12, h: cell.h }
      : { x: cell.x, y: cell.y + block.height + 6, w: cell.w, h: cell.h - block.height - 6 };
  const box = contain(slot, entry.aspect);
  const items: PageItem[] = [...block.draw(cell.x, top), ...pictureItems(measure, entry, box)];
  return { area: box.w * box.h, hidden: block.hidden, items };
}

function grid(count: number, cols: number, rows: number): Box[] {
  const w = (AREA.w - GAP * (cols - 1)) / cols;
  const h = (AREA.h - GAP * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => ({
    x: AREA.x + (i % cols) * (w + GAP),
    y: AREA.y + Math.floor(i / cols) * (h + GAP),
    w,
    h,
  }));
}

function arrangements(count: number, perPage: number): Array<[Box[], Mode]> {
  if (perPage <= 1) return [[grid(count, 1, 1), 'stack']];
  if (perPage === 2) {
    return [
      [grid(count, 1, 2), 'stack'],
      [grid(count, 2, 1), 'stack'],
    ];
  }
  if (perPage === 3) {
    return [
      [grid(count, 1, 3), 'side'],
      [grid(count, 1, 3), 'stack'],
    ];
  }
  return [[grid(count, 2, 2), 'stack']];
}

/**
 * The arrangement that shows all the data and gives the pictures of this page the most room wins. A last page
 * with one or two pictures is arranged for that many, with the type sizes of the chosen count.
 */
export function picturesSheet(
  measure: Measure,
  title: SheetTitle,
  entries: readonly PictureEntry[],
  perPage: number,
): Sheet & { hidden: number[] } {
  let best: { area: number; hidden: number; each: number[]; items: PageItem[] } | null = null;
  const places = entries.length <= 2 ? entries.length : perPage;
  for (const [cells, mode] of arrangements(entries.length, places)) {
    const made = entries.map((entry, i) => pictureCell(measure, cells[i]!, entry, perPage, mode));
    const area = made.reduce((total, m) => total + m.area, 0);
    const hidden = made.reduce((total, m) => total + m.hidden, 0);
    if (best && (hidden > best.hidden || (hidden === best.hidden && area <= best.area * 1.02))) continue;
    const items = made.flatMap((m) => m.items);
    // Rules between rows of pictures
    const first = cells[0];
    cells.forEach((cell, i) => {
      const previous = cells[i - 1];
      if (first && previous && cell.y > previous.y) {
        items.push(lineItem(AREA.x, cell.y - GAP / 2, AREA.x + AREA.w, cell.y - GAP / 2, 0.4, COLORS.head));
      }
    });
    best = { area, hidden, each: made.map((m) => m.hidden), items };
  }
  return { title, items: best?.items ?? [], framed: true, hidden: best?.each ?? [] };
}

const statsOf = (s: ScreenSpec): PictureEntry['stats'] => [
  ['Screen resolution', s.resolution],
  ['Size', s.size, s.sizeMm],
  ['Panels (W x H)', s.configuration],
  ['Panel size', s.panelSize],
  ['Panel resolution', s.panelResolution],
];

export function screensSheet(measure: Measure, screens: readonly ScreenEntry[], perPage: number): Sheet {
  const entries = screens.map(({ spec, key, aspect }) => ({ name: spec.name, stats: statsOf(spec), key, aspect }));
  return picturesSheet(measure, 'Screen Details', entries, perPage);
}
