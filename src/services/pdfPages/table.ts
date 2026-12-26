/** Tables of the PDF pages and how their rows are split between pages (pure). */
import { COLORS, fitText, lineItem, singleLine, textItem, type Measure, type PageItem } from './sheet';

export const ROW_H = 18;

/**
 * How many rows go on each page. A page never gets a single row of a longer table: the first one stays empty
 * instead (the table starts on the next page), and the last two rows move together.
 */
export function splitRows(total: number, firstCapacity: number, pageCapacity: number): number[] {
  if (total <= firstCapacity) return [total];
  const capacity = Math.max(2, pageCapacity);
  const chunks: number[] = [];
  let left = total;
  let room = Math.max(0, firstCapacity);
  while (left > room) {
    let take = room;
    if (left - take === 1) take--;
    if (take < 2) take = 0;
    chunks.push(take);
    left -= take;
    room = capacity;
  }
  chunks.push(left);
  return chunks;
}

/**
 * "NAME - what (continued)" on one line, so that a continued page tells whose table it is; a long name is cut.
 * `note` says something else about the table, such as where it goes on.
 */
export function continuedCaption(
  measure: Measure,
  width: number,
  name: string,
  what: string,
  note = 'continued',
): string {
  const suffix = ` - ${what} (${note})`;
  const room = width - 10 - measure(suffix, 8.5, true);
  return `${fitText(measure, singleLine(name), room, 8.5, true).text}${suffix}`;
}

/** How a row that has to stand out is printed. */
export interface RowStyle {
  bold?: boolean;
  color?: string;
}

/** A table with its top left corner at (x, y): an optional caption over all columns, the header and the rows. */
export function tableItems(
  measure: Measure,
  x: number,
  y: number,
  widths: readonly number[],
  head: readonly string[],
  rows: ReadonlyArray<readonly string[]>,
  caption?: string,
  /** By the index of the row among `rows`. */
  styles: ReadonlyArray<RowStyle | undefined> = [],
): PageItem[] {
  const total = widths.reduce((a, b) => a + b, 0);
  const all = [...(caption === undefined ? [] : [[caption]]), head, ...rows];
  const headCount = caption === undefined ? 1 : 2;
  const fills: PageItem[] = [];
  const items: PageItem[] = [];
  const thin = (x1: number, y1: number, x2: number, y2: number) => lineItem(x1, y1, x2, y2, 0.5, COLORS.line);

  all.forEach((row, i) => {
    const isHead = i < headCount;
    const top = y + i * ROW_H;
    if (isHead) fills.push({ kind: 'rect', box: { x, y: top, w: total, h: ROW_H }, fill: COLORS.head });
    let left = x;
    row.forEach((value, c) => {
      const width = row.length === 1 ? total : (widths[c] ?? 0);
      const style = isHead ? undefined : styles[i - headCount];
      items.push(
        ...textItem(measure, left + 5, top + 12.5, value, isHead ? 8.5 : 10, {
          bold: isHead || style?.bold,
          color: style?.color,
          max: width - 10,
          min: isHead ? 7.5 : 8.5,
        }),
        thin(left, top, left, top + ROW_H),
      );
      left += width;
    });
    items.push(thin(left, top, left, top + ROW_H), thin(x, top, x + total, top));
  });
  const end = y + all.length * ROW_H;
  return [...fills, ...items, thin(x, end, x + total, end)];
}
