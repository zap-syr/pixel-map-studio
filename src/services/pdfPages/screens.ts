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
  textItem,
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
  /** There is no picture to print: its place is shown with a note. */
  missing?: boolean;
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
const MISSING_TEXT = 'Picture file is missing';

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

function dataBlock(measure: Measure, entry: PictureEntry, perPage: number, width: number, mode: Mode, maxH: number) {
  const type = TYPE[perPage] ?? TYPE[4]!;
  // Label, value and the optional mm line; rows keep a gap below the mm line
  const noted = entry.stats.some((stat) => stat[2] !== undefined);
  const blockH = type.label * (noted ? 2.45 : 1.3) + type.value * 1.25;
  const rowH = blockH + 6;
  const nameH = type.name * 1.45;
  const rows = Math.max(1, Math.floor((maxH - nameH - blockH) / rowH) + 1);
  const cols = fitColumns(entry.stats.length, width, mode, rows);
  const room = rows * cols;
  // What still does not fit is counted in the last block
  const hidden = entry.stats.length > room ? entry.stats.length - room + 1 : 0;
  const stats: PictureEntry['stats'] = hidden
    ? [...entry.stats.slice(0, room - 1), ['More fields', `+${hidden} more`]]
    : entry.stats;
  const height = nameH + (Math.ceil(stats.length / cols) - 1) * rowH + blockH;
  const draw = (x: number, y: number): PageItem[] => {
    const items = textItem(measure, x, y + type.name, entry.name, type.name, { bold: true, max: width });
    stats.forEach(([label, value, note], i) => {
      const colW = width / cols;
      const cx = x + (i % cols) * colW;
      const cy = y + nameH + Math.floor(i / cols) * rowH;
      const max = colW - 6;
      items.push(
        ...textItem(measure, cx, cy + type.label, label, type.label, { color: COLORS.muted, max }),
        ...textItem(measure, cx, cy + type.label + type.value * 1.25, value, type.value, {
          bold: true,
          max,
          min: 8,
        }),
        ...textItem(measure, cx, cy + type.label * 2.2 + type.value * 1.25, note ?? '', type.label, {
          color: COLORS.muted,
          max,
        }),
      );
    });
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
    ...textItem(measure, box.x + box.w / 2, box.y + box.h / 2 + 4, MISSING_TEXT, 11, {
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
): Sheet {
  let best: { area: number; hidden: number; items: PageItem[] } | null = null;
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
    best = { area, hidden, items };
  }
  return { title, items: best?.items ?? [], framed: true };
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
