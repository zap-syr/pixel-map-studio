/**
 * The parts of a drawing page (pure): title, boxed mark at its right, row of figures and note lines. Made for the
 * output maps and meant for the cabling pages too; their tables are those of `table.ts`.
 */
import { formatCount } from '../../lib/names';
import { AREA, COLORS, fitText, singleLine, textItem, type Measure, type PageItem } from './sheet';

const TITLE_SIZE = 22;
const MARK_H = 24;
const MARK_MIN_W = 96;
const MARK_SIZE = 11;
const STAT_GAP = 40;
export const NOTE_LINE = 13;
const NOTE_SIZE = 9.5;

/** Width of the boxed mark; the title ends before it. */
export const markWidth = (measure: Measure, text: string): number =>
  Math.max(MARK_MIN_W, measure(text, MARK_SIZE, true) + 24);

/**
 * A boxed word at the top right: what kind of view the page is, or that something is wrong with it. `right` is
 * where the box ends, for a second one beside the first.
 */
export function markItems(
  measure: Measure,
  text: string,
  color: string = COLORS.text,
  right = AREA.x + AREA.w,
): PageItem[] {
  const w = markWidth(measure, text);
  const box = { x: right - w, y: AREA.y, w, h: MARK_H };
  return [
    { kind: 'rect', box, stroke: color, lineWidth: 1.5 },
    ...textItem(measure, box.x + w / 2, box.y + 16, text, MARK_SIZE, { bold: true, color, align: 'center' }),
  ];
}

/** The words and color of the mark that says a page has errors or warnings; null without any. */
export function checkMark(errors: number, warnings: number): { text: string; color: string } | null {
  const parts = [errors > 0 ? formatCount(errors, 'error') : '', warnings > 0 ? formatCount(warnings, 'warning') : ''];
  const text = parts.filter(Boolean).join(', ').toUpperCase();
  return text ? { text, color: errors > 0 ? COLORS.error : COLORS.text } : null;
}

/**
 * The title of the page, "subject - part". The part takes at most half of the room and the subject the rest, each
 * cut if need be, so that both are always there; `reserved` is the width taken by a mark at the right.
 */
export function titleItems(
  measure: Measure,
  subject: string,
  part: string,
  reserved = 0,
): PageItem[] {
  const room = AREA.w - (reserved > 0 ? reserved + 16 : 0);
  const partRoom = room / 2 - measure(' - ', TITLE_SIZE, true);
  const suffix = ` - ${fitText(measure, singleLine(part), partRoom, TITLE_SIZE, true).text}`;
  const head = fitText(measure, singleLine(subject), room - measure(suffix, TITLE_SIZE, true), TITLE_SIZE, true);
  return textItem(measure, AREA.x, AREA.y + 20, `${head.text}${suffix}`, TITLE_SIZE, { bold: true, max: room });
}

/** Figures side by side under the title, each with its name above it; columns as wide as what they hold. */
export function statItems(measure: Measure, stats: ReadonlyArray<readonly [label: string, value: string]>): PageItem[] {
  const widths = stats.map(([label, value]) => Math.max(measure(label, 9, false), measure(value, 13, false)));
  const free = AREA.w - widths.reduce((a, b) => a + b, 0);
  const gap = Math.min(STAT_GAP, free / Math.max(1, stats.length - 1));
  let x = AREA.x;
  return stats.flatMap(([label, value], i) => {
    const at = x;
    x += widths[i]! + gap;
    return [
      ...textItem(measure, at, AREA.y + 40.5, label, 9, { color: COLORS.muted }),
      ...textItem(measure, at, AREA.y + 56, value, 13),
    ];
  });
}

export interface Note {
  /** Printed in bold in front of the text. */
  lead?: string;
  text: string;
  color?: string;
}

/** One line per note, shrunk a little and then cut, so that the height of the notes is known without the font. */
export function noteItems(measure: Measure, y: number, notes: readonly Note[]): PageItem[] {
  return notes.flatMap(({ lead, text, color }, i) => {
    const baseline = y + i * NOTE_LINE + NOTE_SIZE;
    const indent = lead ? measure(`${lead} `, NOTE_SIZE, true) : 0;
    return [
      ...(lead ? textItem(measure, AREA.x, baseline, lead, NOTE_SIZE, { bold: true, color }) : []),
      ...textItem(measure, AREA.x + indent, baseline, text, NOTE_SIZE, { color, max: AREA.w - indent, min: 8 }),
    ];
  });
}
