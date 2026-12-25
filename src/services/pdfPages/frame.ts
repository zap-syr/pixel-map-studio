/** The double border and the title block strip of a page (pure). */
import { getMarkBox, MARK_RATIO, MARK_SVG } from '../../lib/logoMark';
import type { PdfProjectMetadata } from '../../types/pdf';
import { NOTICE_MAX_LENGTH } from '../../types/pdf';
import {
  COLORS,
  INNER_INSET,
  OUTER_INSET,
  PAGE_H,
  PAGE_W,
  STRIP_H,
  STRIP_Y,
  contain,
  fitText,
  formatPrintDate,
  lineItem,
  singleLine,
  textItem,
  wrapText,
  type Box,
  type Measure,
  type PageItem,
  type SheetTitle,
} from './sheet';

export const CELL_WIDTHS = { notice: 214, logo: 112, project: 176, title: 164, drawn: 90, page: 46 };

export const NOTICE_MAX_LINES = 5;
const NOTICE_SIZE = 6.5;
const NOTICE_LINE = 7.8;

/** The logo of the app, sized to leave the cell the air of an uploaded one (about 94 of its 112 pt). */
const APP_MARK_H = 17;
const APP_NAME_SIZE = 10;
const APP_LOGO_GAP = 3.6;

export interface FrameLogo {
  key: string;
  /** Width / height. */
  aspect: number;
}

/**
 * The notice as printed: `{company}` filled in and wrapped to the cell. Never more than five lines; what does
 * not fit ends with "...".
 */
export function getNoticeLines(measure: Measure, notice: string, companyName: string, width: number): string[] {
  const company = singleLine(companyName) || 'its author';
  // A replacement string would treat "$&" and the like in the name as patterns
  const text = notice.slice(0, NOTICE_MAX_LENGTH).replaceAll('{company}', () => company).trim();
  if (!text) return [];
  const lines = wrapText(measure, text, width, NOTICE_SIZE, false);
  if (lines.length <= NOTICE_MAX_LINES) return lines;
  const rest = lines.slice(NOTICE_MAX_LINES - 1).join(' ');
  return [...lines.slice(0, NOTICE_MAX_LINES - 1), fitText(measure, rest, width, NOTICE_SIZE, false).text];
}

/** The mark and the name of the app, centered on cx, cy: what the logo cell shows without an uploaded logo. */
function appLogo(measure: Measure, cx: number, cy: number): PageItem[] {
  const first = 'ScreenMap ';
  const second = 'Studio';
  const markW = APP_MARK_H * MARK_RATIO;
  const firstW = measure(first, APP_NAME_SIZE, true);
  const x = cx - (markW + APP_LOGO_GAP + firstW + measure(second, APP_NAME_SIZE, false)) / 2;
  const nameX = x + markW + APP_LOGO_GAP;
  // Half the height of the capitals (0.71 of the size) below the middle
  const baseline = cy + 0.355 * APP_NAME_SIZE;
  return [
    { kind: 'svg', svg: MARK_SVG, box: getMarkBox(x + markW / 2, cy, APP_MARK_H) },
    ...textItem(measure, nameX, baseline, first, APP_NAME_SIZE, { bold: true }),
    ...textItem(measure, nameX + firstW, baseline, second, APP_NAME_SIZE, { color: COLORS.muted }),
  ];
}

function borders(): PageItem[] {
  return [OUTER_INSET, INNER_INSET].map((inset) => ({
    kind: 'rect',
    box: { x: inset, y: inset, w: PAGE_W - 2 * inset, h: PAGE_H - 2 * inset },
    stroke: COLORS.frame,
    lineWidth: 0.8,
  }));
}

export function buildFrame(
  measure: Measure,
  meta: PdfProjectMetadata,
  logo: FrameLogo | null,
  title: SheetTitle,
  page: number,
  pageCount: number,
): PageItem[] {
  const y0 = STRIP_Y;
  const bottom = PAGE_H - INNER_INSET;
  const widths = CELL_WIDTHS;

  const items: PageItem[] = [...borders(), lineItem(INNER_INSET, y0, PAGE_W - INNER_INSET, y0, 0.8)];
  let x = INNER_INSET;
  /** Returns the left edge of the next cell and draws the line that closes it. */
  const cell = (width: number) => {
    const at = x;
    x += width;
    if (x < PAGE_W - INNER_INSET - 1) items.push(lineItem(x, y0, x, bottom));
    return at;
  };
  const text = (...args: Parameters<typeof textItem> extends [Measure, ...infer R] ? R : never) =>
    items.push(...textItem(measure, ...args));
  const label = (cx: number, value: string) => text(cx + 6, y0 + 10, value, 6.5, { color: COLORS.muted });
  const value = (cx: number, width: number, content: string, size = 11) =>
    text(cx + 6, y0 + 25, content, size, { bold: true, max: width - 12, min: 8 });
  const sub = (cx: number, width: number, content: string) =>
    text(cx + 6, y0 + 39, content, 8, { max: width - 12, min: 7 });

  let at = cell(widths.notice);
  const lines = getNoticeLines(measure, meta.notice, meta.companyName ?? '', widths.notice - 12);
  const top = y0 + (STRIP_H - lines.length * NOTICE_LINE) / 2;
  lines.forEach((line, i) => text(at + 6, top + 6 + i * NOTICE_LINE, line, NOTICE_SIZE, { color: COLORS.muted }));

  at = cell(widths.logo);
  if (logo) {
    const slot: Box = { x: at + 8, y: y0 + 7, w: widths.logo - 16, h: STRIP_H - 14 };
    items.push({ kind: 'image', key: logo.key, box: contain(slot, logo.aspect) });
  } else {
    items.push(...appLogo(measure, at + widths.logo / 2, y0 + STRIP_H / 2));
  }

  at = cell(widths.project);
  label(at, 'Project');
  const who = [meta.client, meta.venue ?? ''].map(singleLine).filter(Boolean).join(', ');
  const name = singleLine(meta.projectName);
  if (!who && measure(name, 12, true) > widths.project - 12) {
    // The free second line takes the rest of a long name; only that line is cut
    const [first = '', ...rest] = wrapText(measure, name, widths.project - 12, 11, true);
    text(at + 6, y0 + 24, first, 11, { bold: true });
    text(at + 6, y0 + 38, rest.join(' '), 11, { bold: true, max: widths.project - 12 });
  } else {
    value(at, widths.project, name, 12);
    sub(at, widths.project, who);
  }

  at = cell(widths.title);
  label(at, 'Sheet title');
  value(at, widths.title, title);
  sub(at, widths.title, formatPrintDate(meta.date));

  at = cell(widths.drawn);
  label(at, 'Drawn by');
  value(at, widths.drawn, meta.drawnBy);
  sub(at, widths.drawn, meta.version.trim() ? `Version ${meta.version.trim()}` : '');

  at = x;
  text(at + widths.page / 2, y0 + 10, 'Page', 6.5, { color: COLORS.muted, align: 'center' });
  text(at + widths.page / 2, y0 + 27, String(page), 15, { bold: true, align: 'center' });
  text(at + widths.page / 2, y0 + 39, `of ${pageCount}`, 8, { align: 'center' });
  return items;
}
