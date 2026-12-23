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
  /**
   * Own data of any length (a custom page): blocks may take several columns or two lines, the picture gives up
   * room for them, and only what still does not fit is counted as hidden.
   */
  wrap?: boolean;
}

/** Name, value and label size by pictures per page. */
const TYPE: Record<number, { name: number; value: number; label: number }> = {
  1: { name: 22, value: 16, label: 9.5 },
  2: { name: 17, value: 13, label: 9 },
  3: { name: 15, value: 12, label: 8.5 },
  4: { name: 14, value: 11.5, label: 8.5 },
};
type Type = (typeof TYPE)[number];

const GAP = 14;
const SIDE_W = 232;
/** The outline lies this far outside the picture: the shapes of a page are drawn below its pictures. */
const OUTLINE = 0.3;
/** Space between the columns and the rows of the data. */
const SPACE = 6;
/**
 * The least room a picture of a custom page keeps below its data: this share of its cell height, and never
 * less than the points after it.
 */
const PICTURE_SHARE = 0.3;
const PICTURE_MIN = 60;
/** The narrowest column of own data. */
const COLUMN_MIN = 72;
const RESOLUTION = 'Resolution';

/** `stack`: data over the picture. `side`: data in a column to the left of it. */
type Mode = 'stack' | 'side';

interface Cell {
  col: number;
  span: number;
  stat: PictureEntry['stats'][number];
  labelLines: number;
  valueLines: number;
}

interface Row {
  cells: Cell[];
  /** Height the second line of a label adds above the values of the row. */
  labelExtra: number;
  height: number;
}

interface Layout {
  cols: number;
  rows: Row[];
  /** Blocks that are not shown. */
  hidden: number;
  /** Shown blocks whose label or value is cut. */
  cut: number;
  /** It takes more columns than is usual for this width. */
  crowded: boolean;
}

const usualColumns = (width: number, mode: Mode): number => (mode === 'side' ? 2 : width >= 560 ? 5 : 3);

/** "Screen Details": short values of a known number, all shown in the usual columns. */
function plainLayout(entry: PictureEntry, type: Type, width: number, mode: Mode): Layout {
  const cols = usualColumns(width, mode);
  // Label, value and the mm line; rows keep a gap below the mm line
  const height = type.label * 2.45 + type.value * 1.25;
  const rows = Array.from({ length: Math.ceil(entry.stats.length / cols) }, (_, row) => ({
    cells: entry.stats
      .slice(row * cols, (row + 1) * cols)
      .map((stat, col) => ({ col, span: 1, stat, labelLines: 1, valueLines: 1 })),
    labelExtra: 0,
    height,
  }));
  return { cols, rows, hidden: 0, cut: 0, crowded: false };
}

/**
 * The ways to set own data into `maxH`, the preferred first: every number of columns, texts on one or two
 * lines, and long texts over several columns or cut in one.
 */
function wrapLayouts(
  measure: Measure,
  entry: PictureEntry,
  type: Type,
  width: number,
  mode: Mode,
  maxH: number,
): Layout[] {
  const count = entry.stats.length;
  const blockH = type.label * 1.3 + type.value * 1.25;
  const nameH = type.name * 1.45;
  const usual = mode === 'side' ? 2 : width >= 560 ? Math.min(Math.max(count, 5), 7) : 3;
  const most = mode === 'side' ? 3 : Math.min(8, Math.max(usual, Math.floor(width / COLUMN_MIN)));

  const widths = new Map<string, number>();
  const wrapped = new Map<string, number>();
  /** Lines a text needs at this width, 3 standing for "more than two". */
  const linesOf = (text: string, max: number, size: number, bold: boolean): number => {
    const key = `${size} ${text}`;
    let one = widths.get(key);
    if (one === undefined) widths.set(key, (one = measure(singleLine(text), size, bold)));
    if (one <= max) return 1;
    if (one > 2 * max) return 3;
    const wrapKey = `${max} ${key}`;
    let lines = wrapped.get(wrapKey);
    if (lines === undefined) wrapped.set(wrapKey, (lines = wrapText(measure, singleLine(text), max, size, bold).length));
    return Math.min(lines, 3);
  };

  const layout = (cols: number, lines: number, spanning: boolean): Layout => {
    const measured = entry.stats.map((stat) => {
      const [label, value] = stat;
      // A pixel size is read as one: it is never broken
      const valueMost = label === RESOLUTION ? 1 : lines;
      let span = 1;
      for (;;) {
        const max = (span * width) / cols - SPACE;
        const labelLines = linesOf(label, max, type.label, false);
        const valueLines = linesOf(value, max, type.value, true);
        const whole = labelLines <= lines && valueLines <= valueMost;
        if (whole || !spanning || span === cols) {
          return { span, stat, whole, labelLines: Math.min(labelLines, lines), valueLines: Math.min(valueLines, valueMost) };
        }
        span++;
      }
    });

    const rows: Cell[][] = [[]];
    let col = 0;
    for (const { span, stat, labelLines, valueLines } of measured) {
      if (col + span > cols) {
        rows.push([]);
        col = 0;
      }
      rows[rows.length - 1]!.push({ col, span, stat, labelLines, valueLines });
      col += span;
    }
    const sized = (cells: Cell[]): Row => {
      const labelExtra = (Math.max(1, ...cells.map((c) => c.labelLines)) - 1) * type.label * 1.2;
      const valueExtra = (Math.max(1, ...cells.map((c) => c.valueLines)) - 1) * type.value * 1.2;
      return { cells, labelExtra, height: blockH + labelExtra + valueExtra };
    };

    const taken: Row[] = [];
    let height = nameH - SPACE;
    for (const cells of rows) {
      const row = sized(cells);
      if (taken.length > 0 && height + SPACE + row.height > maxH) break;
      height += SPACE + row.height;
      taken.push(row);
    }
    let shown = taken.reduce((total, row) => total + row.cells.length, 0);
    if (shown < count) {
      // The last shown row needs a free column for the counter
      const last = taken[taken.length - 1]!;
      const cells = [...last.cells];
      const end = () => {
        const cell = cells[cells.length - 1];
        return cell ? cell.col + cell.span : 0;
      };
      while (end() >= cols) {
        cells.pop();
        shown--;
      }
      const more: Cell = {
        col: end(),
        span: 1,
        stat: ['More fields', `+${count - shown} more`],
        labelLines: 1,
        valueLines: 1,
      };
      taken[taken.length - 1] = sized([...cells, more]);
    }
    const cut = measured.slice(0, shown).filter((block) => !block.whole).length;
    return { cols, rows: taken, hidden: count - shown, cut, crowded: cols > usual };
  };

  const columns = Array.from({ length: most }, (_, i) => i + 1).sort(
    (a, b) => Math.abs(a - usual) - Math.abs(b - usual),
  );
  return [1, 2].flatMap((lines) => columns.flatMap((cols) => [layout(cols, lines, true), layout(cols, lines, false)]));
}

const layoutHeight = (layout: Layout, type: Type): number =>
  type.name * 1.45 + layout.rows.reduce((total, row) => total + row.height, 0) + SPACE * Math.max(0, layout.rows.length - 1);

function drawData(
  measure: Measure,
  name: string,
  layout: Layout,
  type: Type,
  x: number,
  y: number,
  width: number,
): PageItem[] {
  const items = textItem(measure, x, y + type.name, name, type.name, { bold: true, max: width });
  const colW = width / layout.cols;
  let cy = y + type.name * 1.45;
  for (const row of layout.rows) {
    for (const { col, span, stat, labelLines, valueLines } of row.cells) {
      const [label, value, note] = stat;
      const cx = x + col * colW;
      const max = span * colW - SPACE;
      splitText(measure, label, max, type.label, false, labelLines).forEach((text, line) => {
        const at = cy + type.label + line * type.label * 1.2;
        items.push(...textItem(measure, cx, at, text, type.label, { color: COLORS.muted, max }));
      });
      const valueY = cy + type.label + row.labelExtra + type.value * 1.25;
      splitText(measure, value, max, type.value, true, valueLines).forEach((text, line) => {
        const at = valueY + line * type.value * 1.2;
        items.push(...textItem(measure, cx, at, text, type.value, { bold: true, max, min: 8 }));
      });
      items.push(
        ...textItem(measure, cx, valueY + type.label * 1.2, note ?? '', type.label, { color: COLORS.muted, max }),
      );
    }
    cy += row.height + SPACE;
  }
  return items;
}

/** A text on one line, or on two with `lines` = 2; what is beyond is cut when it is drawn. */
function splitText(measure: Measure, text: string, width: number, size: number, bold: boolean, lines: number): string[] {
  if (lines === 1) return [text];
  const [first = '', ...rest] = wrapText(measure, singleLine(text), width, size, bold);
  return rest.length > 0 ? [first, rest.join(' ')] : [first];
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

/** How good a result is: less hidden, then less cut, then in the usual columns, then a larger picture. */
interface Score {
  hidden: number;
  cut: number;
  crowded?: boolean;
  area: number;
}

/** The earlier of two equally good results stays: a slightly larger picture is no reason to change. */
function isBetter(next: Score, best: Score): boolean {
  if (next.hidden !== best.hidden) return next.hidden < best.hidden;
  if (next.cut !== best.cut) return next.cut < best.cut;
  if (next.crowded !== best.crowded) return !next.crowded;
  return next.area > best.area * 1.02;
}

function pictureCell(measure: Measure, cell: Box, entry: PictureEntry, perPage: number, mode: Mode) {
  const type = TYPE[perPage] ?? TYPE[4]!;
  const width = mode === 'side' ? SIDE_W : cell.w;
  const maxH = mode === 'side' ? cell.h : cell.h - SPACE - Math.max(PICTURE_MIN, cell.h * PICTURE_SHARE);
  const layouts = entry.wrap
    ? wrapLayouts(measure, entry, type, width, mode, maxH)
    : [plainLayout(entry, type, width, mode)];

  const place = (layout: Layout) => {
    const height = layoutHeight(layout, type);
    const slot: Box =
      mode === 'side'
        ? { x: cell.x + SIDE_W + 12, y: cell.y, w: cell.w - SIDE_W - 12, h: cell.h }
        : { x: cell.x, y: cell.y + height + SPACE, w: cell.w, h: cell.h - height - SPACE };
    const box = contain(slot, entry.aspect);
    const { hidden, cut, crowded } = layout;
    return { layout, height, box, hidden, cut, crowded, area: box.w * box.h };
  };
  const best = layouts.map(place).reduce((a, b) => (isBetter(b, a) ? b : a));

  const top = mode === 'side' ? cell.y + Math.max(0, (cell.h - best.height) / 2) : cell.y;
  const items: PageItem[] = [
    ...drawData(measure, entry.name, best.layout, type, cell.x, top, width),
    ...pictureItems(measure, entry, best.box),
  ];
  return { area: best.area, hidden: best.hidden, cut: best.cut, items };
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
 * The arrangement that shows the most data and then gives the pictures of this page the most room wins. A last
 * page with one or two pictures is arranged for that many, with the type sizes of the chosen count.
 */
export function picturesSheet(
  measure: Measure,
  title: SheetTitle,
  entries: readonly PictureEntry[],
  perPage: number,
): Sheet & { hidden: number[] } {
  let best: (Score & { each: number[]; items: PageItem[] }) | null = null;
  const places = entries.length <= 2 ? entries.length : perPage;
  for (const [cells, mode] of arrangements(entries.length, places)) {
    const made = entries.map((entry, i) => pictureCell(measure, cells[i]!, entry, perPage, mode));
    const sum = (key: 'area' | 'hidden' | 'cut') => made.reduce((total, m) => total + m[key], 0);
    const score: Score = { hidden: sum('hidden'), cut: sum('cut'), area: sum('area') };
    if (best && !isBetter(score, best)) continue;
    const items = made.flatMap((m) => m.items);
    // Rules between rows of pictures
    const first = cells[0];
    cells.forEach((cell, i) => {
      const previous = cells[i - 1];
      if (first && previous && cell.y > previous.y) {
        items.push(lineItem(AREA.x, cell.y - GAP / 2, AREA.x + AREA.w, cell.y - GAP / 2, 0.4, COLORS.head));
      }
    });
    best = { ...score, each: made.map((m) => m.hidden), items };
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
  const { title, items, framed } = picturesSheet(measure, 'Screen Details', entries, perPage);
  return { title, items, framed };
}
