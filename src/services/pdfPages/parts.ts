/**
 * The parts of a drawing page (pure): title, boxed mark at its right, row of figures and note lines. Made for the
 * output maps and meant for the cabling pages too; their tables are those of `table.ts`.
 */
import { formatCount } from '../../lib/names';
import { AREA, COLORS, fitMiddle, fitText, singleLine, textItem, type Measure, type PageItem } from './sheet';

const TITLE_SIZE = 22;
const MARK_H = 24;
const MARK_MIN_W = 96;
const MARK_SIZE = 11;
const STAT_GAP = 40;
/** Figures that do not fit side by side are cut, so that this much stays between them. */
const STAT_MIN_GAP = 10;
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
 * cut if need be, so that both are always there; `reserved` is the width taken by a mark at the right. With `middle`
 * the subject loses its middle instead of its end, for names that differ at their end only.
 */
export function titleItems(
  measure: Measure,
  subject: string,
  part: string,
  reserved = 0,
  middle = false,
): PageItem[] {
  const room = AREA.w - (reserved > 0 ? reserved + 16 : 0);
  const partRoom = room / 2 - measure(' - ', TITLE_SIZE, true);
  const suffix = ` - ${fitText(measure, singleLine(part), partRoom, TITLE_SIZE, true).text}`;
  const headRoom = room - measure(suffix, TITLE_SIZE, true);
  const head = middle
    ? fitMiddle(measure, singleLine(subject), headRoom, TITLE_SIZE, true)
    : fitText(measure, singleLine(subject), headRoom, TITLE_SIZE, true).text;
  return textItem(measure, AREA.x, AREA.y + 20, `${head}${suffix}`, TITLE_SIZE, { bold: true, max: room });
}

/** The widest a column may be so that all fit side by side: the wide ones share what the narrow ones leave. */
function getShare(widths: readonly number[], room: number): number {
  const ascending = [...widths].sort((a, b) => a - b);
  let left = room;
  for (const [i, width] of ascending.entries()) {
    const each = left / (ascending.length - i);
    if (width > each) return each;
    left -= width;
  }
  return room;
}

/** Figures side by side under the title, each with its name above it; columns as wide as what they hold. */
export function statItems(measure: Measure, stats: ReadonlyArray<readonly [label: string, value: string]>): PageItem[] {
  const gaps = Math.max(1, stats.length - 1);
  const natural = stats.map(([label, value]) => Math.max(measure(label, 9, false), measure(value, 13, false)));
  const share = getShare(natural, AREA.w - STAT_MIN_GAP * gaps);
  const widths = natural.map((width) => Math.min(width, share));
  const free = AREA.w - widths.reduce((a, b) => a + b, 0);
  const gap = Math.min(STAT_GAP, free / gaps);
  let x = AREA.x;
  return stats.flatMap(([label, value], i) => {
    const at = x;
    const max = widths[i]! + 0.5;
    x += widths[i]! + gap;
    return [
      ...textItem(measure, at, AREA.y + 40.5, label, 9, { color: COLORS.muted, max, min: 8 }),
      ...textItem(measure, at, AREA.y + 56, value, 13, { max, min: 10 }),
    ];
  });
}

export interface Note {
  /** Printed in bold in front of the text. */
  lead?: string;
  text: string;
  color?: string;
  /** The whole line, not only its lead. */
  bold?: boolean;
}

/** One line per note, shrunk a little and then cut, so that the height of the notes is known without the font. */
export function noteItems(measure: Measure, y: number, notes: readonly Note[], line = NOTE_LINE): PageItem[] {
  return notes.flatMap(({ lead, text, color, bold }, i) => {
    const baseline = y + i * line + NOTE_SIZE;
    const indent = lead ? measure(`${lead} `, NOTE_SIZE, true) : 0;
    return [
      ...(lead ? textItem(measure, AREA.x, baseline, lead, NOTE_SIZE, { bold: true, color }) : []),
      ...textItem(measure, AREA.x + indent, baseline, text, NOTE_SIZE, { bold, color, max: AREA.w - indent, min: 8 }),
    ];
  });
}
