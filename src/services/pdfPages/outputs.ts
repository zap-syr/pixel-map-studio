/**
 * "Output map": one page per output with its drawing and the table of its slices (pure). Which page holds what
 * does not depend on the font, so the dialog can say how many pages a map takes.
 */
import { analyzeOutputMap, type OutputCheck } from '../../lib/outputMap/checks';
import { getOutputTable, getUsedPercent, type TableRow } from '../../lib/outputMap/report';
import { formatCount } from '../../lib/names';
import type { MediaOutput, OutputMap } from '../../types/outputMap';
import type { PatternConfig } from '../../types/pattern';
import { getDrawingBounds, getOutputDrawing } from './outputDrawing';
import { markItems, markWidth, noteItems, NOTE_LINE, statItems, titleItems, type Note } from './parts';
import { AREA, COLORS, type Measure, type PageItem, type Sheet } from './sheet';
import { continuedCaption, ROW_H, splitRows, tableItems } from './table';

const HEAD = ['No', 'Screen', 'Source x, y, w, h (px)', 'Panels (W x H)', 'Destination x, y, w, h (px)', 'Rotation'];
const FIXED_WIDTHS = [36, 90, 160, 168, 180];
const WIDTHS = [...FIXED_WIDTHS, AREA.w - FIXED_WIDTHS.reduce((a, b) => a + b, 0)];

const PICTURE_TOP = AREA.y + 70;
const PICTURE_H = 270;
const PICTURE_GAP = 22;
const NOTE_GAP = 16;
/** The drawing shrinks down to this share of the content height to keep the table on one page. */
const PICTURE_MIN = 0.3;
/** The share it gets when the table continues on the next page anyway. */
const PICTURE_SPLIT = 0.45;
/** Lines of checks printed on a page; what has no room is counted in the last one. */
const MAX_CHECK_LINES = 6;
/** A table that continues starts with this many rows at least. */
const MIN_FIRST_ROWS = 4;

const EXPLANATION =
  "Source is in the screen's own pixels, destination in the pixels of the output, both from the top-left corner. " +
  'Pixel for pixel, no scaling. Hatched: not used by any screen.';
// The line under the explanation, when the drawing left something out
const EDGE_NOTE = 'Thick edge: top of the screen.';
const NUMBER_NOTE = 'Slices without a number: see the table.';

export interface OutputPagePlan {
  output: MediaOutput;
  rows: TableRow[];
  notes: Note[];
  /** Lines the layout keeps for the notes: the one about what the drawing leaves out counts, needed or not. */
  noteLines: number;
  /** Words of the boxed mark; null when the output has no errors or warnings. */
  mark: { text: string; color: string } | null;
  pictureH: number;
  /** True when table and notes share the first page with the drawing, the notes under the table. */
  fits: boolean;
  /** Rows of the table on the first page and on the following ones. */
  chunks: number[];
}

/** The errors and warnings about this output or about a screen that has a slice in it. */
function getOutputChecks(checks: readonly OutputCheck[], output: MediaOutput): OutputCheck[] {
  const slices = new Set(output.slices.map((s) => s.id));
  return checks.filter(
    (c) => c.level !== 'note' && (c.outputId === output.id || c.sliceIds.some((id) => slices.has(id))),
  );
}

function getMark(checks: readonly OutputCheck[]): OutputPagePlan['mark'] {
  const errors = checks.filter((c) => c.level === 'error').length;
  const warnings = checks.length - errors;
  const parts = [errors > 0 ? formatCount(errors, 'error') : '', warnings > 0 ? formatCount(warnings, 'warning') : ''];
  const text = parts.filter(Boolean).join(', ').toUpperCase();
  return text ? { text, color: errors > 0 ? COLORS.error : COLORS.text } : null;
}

/** One line per check, equal ones merged. */
function getCheckLines(checks: readonly OutputCheck[]): Array<{ check: OutputCheck; count: number }> {
  const lines = new Map<string, { check: OutputCheck; count: number }>();
  for (const check of checks) {
    const key = `${check.level} ${check.text}`;
    const line = lines.get(key);
    if (line) line.count++;
    else lines.set(key, { check, count: 1 });
  }
  return [...lines.values()];
}

function getNotes(checks: readonly OutputCheck[], rowCount: number): Note[] {
  const lines = getCheckLines(checks);
  const shown = lines.slice(0, lines.length > MAX_CHECK_LINES ? MAX_CHECK_LINES - 1 : MAX_CHECK_LINES);
  const rest = checks.length - shown.reduce((sum, line) => sum + line.count, 0);
  return [
    ...(rowCount === 0 ? [{ text: 'No screen is placed in this output.' }] : []),
    { text: EXPLANATION },
    ...shown.map(({ check, count }) => {
      const text = count > 1 ? `${check.text} (x${count})` : check.text;
      return check.level === 'error' ? { lead: 'Error:', text, color: COLORS.error } : { lead: 'Warning:', text };
    }),
    ...(rest > 0 ? [{ text: `${rest} more are not listed.` }] : []),
  ];
}

function planOutput(
  output: MediaOutput,
  patterns: readonly PatternConfig[],
  checks: readonly OutputCheck[],
): OutputPagePlan {
  const rows = getOutputTable(output, patterns);
  const own = getOutputChecks(checks, output);
  const notes = getNotes(own, rows.length);
  const bounds = getDrawingBounds(output, patterns);
  const tallest = Math.min(PICTURE_H, (AREA.w * bounds.height) / bounds.width);
  const bottom = AREA.y + AREA.h;
  const noteLines = notes.length + (rows.length > 0 ? 1 : 0);
  const notesH = noteLines * NOTE_LINE;
  const tableH = rows.length > 0 ? (rows.length + 1) * ROW_H : 0;
  const room = bottom - PICTURE_TOP - PICTURE_GAP - tableH - NOTE_GAP - notesH;
  const base = { output, rows, notes, noteLines, mark: getMark(own) };

  if (room >= Math.min(AREA.h * PICTURE_MIN, tallest)) {
    return { ...base, pictureH: Math.min(tallest, room), fits: true, chunks: [rows.length] };
  }
  // The drawing gives up height rather than leave a row or two of the table on this page (1 pt for rounding)
  const forRows = bottom - PICTURE_TOP - 2 * NOTE_GAP - notesH - (MIN_FIRST_ROWS + 1) * ROW_H - 1;
  const pictureH = Math.min(tallest, AREA.h * PICTURE_SPLIT, forRows);
  const tableY = PICTURE_TOP + pictureH + NOTE_GAP + notesH + NOTE_GAP;
  // Every page of the table holds the header above its rows, a following one the caption too
  const first = Math.floor((bottom - tableY) / ROW_H) - 1;
  return {
    ...base,
    pictureH,
    fits: false,
    chunks: splitRows(rows.length, first, Math.floor(AREA.h / ROW_H) - 2),
  };
}

export function planOutputPages(map: OutputMap, patterns: readonly PatternConfig[]): OutputPagePlan[] {
  const { checks } = analyzeOutputMap(map, patterns);
  return map.outputs.map((output) => planOutput(output, patterns, checks));
}

export const countOutputPages = (map: OutputMap, patterns: readonly PatternConfig[]): number =>
  planOutputPages(map, patterns).reduce((sum, page) => sum + page.chunks.length, 0);

export function outputSheets(
  measure: Measure,
  map: OutputMap,
  patterns: readonly PatternConfig[],
): Sheet[] {
  const name = map.name || 'Untitled';
  return planOutputPages(map, patterns).flatMap(({ output, rows, notes, noteLines, mark, pictureH, fits, chunks }) => {
    const cells = rows.map((r) => [`${r.no}`, r.screen, r.source, r.panels, r.destination, r.rotation]);
    const drawing = getOutputDrawing(measure, output, patterns, { x: AREA.x, y: PICTURE_TOP, w: AREA.w, h: pictureH });
    const items: PageItem[] = [
      ...titleItems(measure, name, output.name, mark ? markWidth(measure, mark.text) : 0),
      ...(mark ? markItems(measure, mark.text, mark.color) : []),
      ...statItems(measure, [
        ['Output resolution', `${output.width} x ${output.height} px`],
        ['Refresh rate', `${output.refreshHz} Hz`],
        ['Slices', `${rows.length}`],
        ['Used', `${getUsedPercent(output, patterns)}% of the output`],
      ]),
      { kind: 'svg', svg: drawing.svg, box: drawing.box },
    ];
    const sheets: Sheet[] = [{ title: 'Output map', items, framed: true }];
    const under = PICTURE_TOP + pictureH;
    const tableY = fits ? under + PICTURE_GAP : under + 2 * NOTE_GAP + noteLines * NOTE_LINE;
    // With the table on one page the notes follow it; a long table goes below them
    const noteY = fits
      ? tableY + (cells.length > 0 ? (cells.length + 1) * ROW_H : 0) + NOTE_GAP - 4
      : under + NOTE_GAP;
    const left = [drawing.wordsDropped ? EDGE_NOTE : '', drawing.numbersDropped ? NUMBER_NOTE : '']
      .filter(Boolean)
      .join(' ');
    // An output with a slice has no line before the explanation
    const printed = left ? [...notes.slice(0, 1), { text: left }, ...notes.slice(1)] : notes;
    items.push(...noteItems(measure, noteY, printed));

    let start = 0;
    chunks.forEach((count, i) => {
      const part = cells.slice(start, start + count);
      start += count;
      if (i === 0) {
        if (count > 0) items.push(...tableItems(measure, AREA.x, tableY, WIDTHS, HEAD, part));
        return;
      }
      const caption = continuedCaption(measure, AREA.w, `${name} - ${output.name}`, 'slices');
      sheets.push({
        title: 'Output map',
        items: tableItems(measure, AREA.x, AREA.y, WIDTHS, HEAD, part, caption),
        framed: true,
      });
    });
    return sheets;
  });
}
