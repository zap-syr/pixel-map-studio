/** "Screen Details": one to four screens per page, the data above each picture (pure). */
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
} from './sheet';

export interface ScreenEntry {
  spec: ScreenSpec;
  key: string;
  /** Width / height of the picture. */
  aspect: number;
}

/** Name, value and label size by screens per page. */
const TYPE: Record<number, { name: number; value: number; label: number }> = {
  1: { name: 22, value: 16, label: 9.5 },
  2: { name: 17, value: 13, label: 9 },
  3: { name: 15, value: 12, label: 8.5 },
  4: { name: 14, value: 11.5, label: 8.5 },
};

const GAP = 14;
const SIDE_W = 232;

/** `stack`: data over the picture. `side`: data in a column to the left of it. */
type Mode = 'stack' | 'side';

const statsOf = (s: ScreenSpec): Array<[label: string, value: string, note?: string]> => [
  ['Screen resolution', s.resolution],
  ['Size', s.size, s.sizeMm],
  ['Panels (W x H)', s.configuration],
  ['Panel size', s.panelSize],
  ['Panel resolution', s.panelResolution],
];

function dataBlock(measure: Measure, spec: ScreenSpec, perPage: number, width: number, mode: Mode) {
  const type = TYPE[perPage] ?? TYPE[4]!;
  const stats = statsOf(spec);
  const cols = mode === 'side' ? 2 : width >= 560 ? 5 : 3;
  // Label, value and the optional mm line; rows keep a gap below the mm line
  const blockH = type.label * 2.45 + type.value * 1.25;
  const rowH = blockH + 6;
  const height = type.name * 1.45 + (Math.ceil(stats.length / cols) - 1) * rowH + blockH;
  const draw = (x: number, y: number): PageItem[] => {
    const items = textItem(measure, x, y + type.name, spec.name, type.name, { bold: true, max: width });
    stats.forEach(([label, value, note], i) => {
      const colW = width / cols;
      const cx = x + (i % cols) * colW;
      const cy = y + type.name * 1.45 + Math.floor(i / cols) * rowH;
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
  return { height, draw };
}

function screenCell(measure: Measure, cell: Box, screen: ScreenEntry, perPage: number, mode: Mode) {
  const width = mode === 'side' ? SIDE_W : cell.w;
  const block = dataBlock(measure, screen.spec, perPage, width, mode);
  const top = mode === 'side' ? cell.y + Math.max(0, (cell.h - block.height) / 2) : cell.y;
  const slot: Box =
    mode === 'side'
      ? { x: cell.x + SIDE_W + 12, y: cell.y, w: cell.w - SIDE_W - 12, h: cell.h }
      : { x: cell.x, y: cell.y + block.height + 6, w: cell.w, h: cell.h - block.height - 6 };
  const box = contain(slot, screen.aspect);
  const items: PageItem[] = [...block.draw(cell.x, top), { kind: 'image', key: screen.key, box }];
  return { area: box.w * box.h, items };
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
 * The arrangement that gives the pictures of this page the most room wins. A last page with one or two screens
 * is arranged for that many, with the type sizes of the chosen count.
 */
export function screensSheet(measure: Measure, screens: readonly ScreenEntry[], perPage: number): Sheet {
  let best: { area: number; items: PageItem[] } | null = null;
  const places = screens.length <= 2 ? screens.length : perPage;
  for (const [cells, mode] of arrangements(screens.length, places)) {
    const made = screens.map((screen, i) => screenCell(measure, cells[i]!, screen, perPage, mode));
    const area = made.reduce((total, m) => total + m.area, 0);
    if (best && area <= best.area * 1.02) continue;
    const items = made.flatMap((m) => m.items);
    // Rules between rows of screens
    const first = cells[0];
    cells.forEach((cell, i) => {
      const previous = cells[i - 1];
      if (first && previous && cell.y > previous.y) {
        items.push(lineItem(AREA.x, cell.y - GAP / 2, AREA.x + AREA.w, cell.y - GAP / 2, 0.4, COLORS.head));
      }
    });
    best = { area, items };
  }
  return { title: 'Screen Details', items: best?.items ?? [], framed: true };
}
