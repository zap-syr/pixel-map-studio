import { describe, expect, it } from 'vitest';
import { createDefaultSurface } from '../../lib/defaults';
import { createDefaultDeliverySpec } from '../deliverySpec';
import { createDefaultPdfMetadata, DEFAULT_NOTICE, getSurfaceSpec } from '../pdfLayout';
import { canvasSheets, planCanvasPage } from './canvas';
import { arrangePictures, coverSheet } from './cover';
import { buildFrame, CELL_WIDTHS, getNoticeLines, NOTICE_MAX_LINES } from './frame';
import { screensSheet, type ScreenEntry } from './screens';
import { AREA, contain, fitText, formatPrintDate, INNER_INSET, STRIP_H, STRIP_Y, wrapText, type Measure, type PageItem, type Sheet } from './sheet';
import { specSheets } from './spec';
import { projectorsCaption, surfaceSheets } from './surface';
import { splitRows } from './table';

const measure: Measure = (text, size) => Array.from(text).length * size * 0.55;
const meta = { ...createDefaultPdfMetadata('Launch'), drawnBy: 'Me' };
const texts = (items: readonly PageItem[]) => items.flatMap((i) => (i.kind === 'text' ? [i] : []));
const words = (items: readonly PageItem[]) => texts(items).map((t) => t.text);

/** Every shape, text and picture stays in the content area. */
function expectInside(sheet: Sheet) {
  const eps = 0.01;
  for (const item of sheet.items) {
    const box =
      item.kind === 'text'
        ? { x: item.x, y: item.y - item.size, w: measure(item.text, item.size, item.bold), h: item.size }
        : item.kind === 'line'
          ? { x: item.x1, y: item.y1, w: item.x2 - item.x1, h: item.y2 - item.y1 }
          : item.box;
    expect(box.x).toBeGreaterThanOrEqual(AREA.x - eps);
    expect(box.x + box.w).toBeLessThanOrEqual(AREA.x + AREA.w + eps);
    expect(box.y + box.h).toBeLessThanOrEqual(AREA.y + AREA.h + eps);
    expect(box.h).toBeGreaterThanOrEqual(0);
  }
}

describe('sheet helpers', () => {
  it('shrinks a text before cutting it', () => {
    expect(fitText(measure, 'abcdefgh', 100, 20, false, 10)).toEqual({ text: 'abcdefgh', size: 20 });
    expect(fitText(measure, 'abcdefgh', 60, 20, false, 10)).toEqual({ text: 'abcdefgh', size: 13.5 });
    const cut = fitText(measure, 'abcdefgh'.repeat(5), 60, 20, false, 10);
    expect(cut.size).toBe(10);
    expect(cut.text).toMatch(/\.\.\.$/);
    expect(measure(cut.text, cut.size, false)).toBeLessThanOrEqual(60);
  });

  it('wraps at spaces, keeps line breaks and cuts words longer than a line', () => {
    expect(wrapText(measure, 'aa bb cc\n\ndd', 30, 10, false)).toEqual(['aa bb', 'cc', '', 'dd']);
    expect(wrapText(measure, 'x'.repeat(12), 30, 10, false)).toEqual(['xxxxx', 'xxxxx', 'xx']);
  });

  it('cuts a very long word with a few measurements per line', () => {
    let measured = 0;
    const counting: Measure = (text, size, bold) => {
      measured += text.length;
      return measure(text, size, bold);
    };
    const word = 'x'.repeat(5000);
    expect(wrapText(counting, word, 300, 10, false).join('')).toBe(word);
    // Linear in the length of the word; shortening it letter by letter would read millions
    expect(measured).toBeLessThan(word.length * 30);
    measured = 0;
    expect(fitText(counting, word, 300, 10, false).text.endsWith('...')).toBe(true);
    expect(measured).toBeLessThan(word.length * 3);
  });

  it('prints dates as day, month, year', () => {
    expect(formatPrintDate('2026-08-14')).toBe('14 Aug 2026');
    expect(formatPrintDate('2026-01-05')).toBe('5 Jan 2026');
    expect(formatPrintDate('2026-13-05')).toBe('');
    expect(formatPrintDate('')).toBe('');
  });

  it('fits a picture into a box', () => {
    expect(contain({ x: 0, y: 0, w: 100, h: 100 }, 2)).toEqual({ x: 0, y: 25, w: 100, h: 50 });
    expect(contain({ x: 0, y: 0, w: 100, h: 100 }, 0.5)).toEqual({ x: 25, y: 0, w: 50, h: 100 });
  });
});

describe('title block', () => {
  it('fills in the company name, literally', () => {
    expect(getNoticeLines(measure, 'By {company}.', 'A$&B', 500)).toEqual(['By A$&B.']);
    expect(getNoticeLines(measure, 'By {company}.', ' ', 500)).toEqual(['By its author.']);
    expect(getNoticeLines(measure, '  ', 'X', 500)).toEqual([]);
  });

  it('never gives the notice more than five lines', () => {
    for (const notice of [DEFAULT_NOTICE, 'a\n'.repeat(40), '{company} '.repeat(30)]) {
      const lines = getNoticeLines(measure, notice, 'A very long company name '.repeat(8), 202);
      expect(lines.length).toBeLessThanOrEqual(NOTICE_MAX_LINES);
      for (const line of lines) expect(measure(line, 6.5, false)).toBeLessThanOrEqual(202);
    }
  });

  const frame = (patch: Partial<typeof meta>) => words(buildFrame(measure, { ...meta, ...patch }, null, 'Cover', 1, 3));

  it('shows the logo of the app, inside its cell, only without an uploaded one', () => {
    const items = buildFrame(measure, { ...meta, companyName: 'Acme' }, null, 'Cover', 1, 3);
    expect(words(items)).toEqual(expect.arrayContaining(['ScreenMap', 'Studio']));
    // The typed name stays in the notice and gets no cell of its own
    expect(words(items)).not.toContain('Acme');
    expect(words(items).join(' ')).toContain('Acme');

    const [mark] = items.flatMap((i) => (i.kind === 'svg' ? [i] : []));
    const studio = texts(items).find((t) => t.text === 'Studio')!;
    const left = INNER_INSET + CELL_WIDTHS.notice;
    const right = studio.x + measure(studio.text, studio.size, studio.bold);
    expect(mark!.box.x - left).toBeCloseTo(left + CELL_WIDTHS.logo - right);
    expect(mark!.box.x).toBeGreaterThan(left);
    expect(mark!.box.y + mark!.box.h / 2).toBeCloseTo(STRIP_Y + STRIP_H / 2);

    const own = buildFrame(measure, meta, { key: 'logo', aspect: 3 }, 'Cover', 1, 3);
    expect(own.some((i) => i.kind === 'svg')).toBe(false);
    expect(words(own)).not.toContain('ScreenMap');
    expect(own).toContainEqual(expect.objectContaining({ kind: 'image', key: 'logo' }));
  });

  it('prints no empty client or venue', () => {
    expect(frame({ client: 'Client', venue: '' })).toContain('Client');
    expect(frame({ client: 'Client', venue: 'Hall' })).toContain('Client, Hall');
  });

  it('gives a long project name two lines only without client and venue', () => {
    const name = 'A project with a name that goes on and on well past one line';
    const alone = frame({ projectName: name });
    expect(alone.some((t) => t !== name && name.startsWith(t))).toBe(true);
    const withClient = frame({ projectName: name, client: 'Client' });
    expect(withClient.some((t) => t.startsWith('A project') && t.endsWith('...'))).toBe(true);
  });

  it('keeps a title block of endless names above the lower border', () => {
    const long = 'W'.repeat(300);
    const items = buildFrame(
      measure,
      { ...meta, projectName: long, client: long, venue: long, drawnBy: long, version: long, companyName: long },
      null,
      'File Delivery Specification',
      120,
      120,
    );
    for (const t of texts(items)) {
      expect(t.y).toBeGreaterThan(STRIP_Y);
      expect(t.x + measure(t.text, t.size, t.bold)).toBeLessThanOrEqual(822);
    }
  });
});

describe('screen details', () => {
  const entry = (name: string, aspect: number): ScreenEntry => ({
    key: name,
    aspect,
    spec: {
      name,
      size: '10 x 5 m',
      sizeMm: '10000 x 5000 mm',
      panelSize: '500 x 500 mm',
      panelResolution: '192 x 192 px',
      configuration: '20 x 10',
      resolution: '3840 x 1920 px',
    },
  });

  it('keeps one to four screens of any shape on the page', () => {
    for (const perPage of [1, 2, 3, 4]) {
      for (const aspect of [12, 16 / 9, 1, 0.1]) {
        for (let count = 1; count <= perPage; count++) {
          const screens = Array.from({ length: count }, (_, i) => entry(`${'N'.repeat(200)}${i}`, aspect));
          const sheet = screensSheet(measure, screens, perPage);
          expectInside(sheet);
          expect(sheet.items.filter((i) => i.kind === 'image')).toHaveLength(count);
        }
      }
    }
  });

  it('gives a page with fewer screens the free room and keeps its type sizes', () => {
    const sheet = (count: number, perPage: number) =>
      screensSheet(
        measure,
        Array.from({ length: count }, (_, i) => entry(`s${i}`, 1)),
        perPage,
      );
    const pictures = (s: Sheet) => s.items.flatMap((i) => (i.kind === 'image' ? [i.box] : []));
    const nameSize = (s: Sheet) => texts(s.items)[0]!.size;
    for (const perPage of [2, 3, 4]) {
      const [only] = pictures(sheet(1, perPage));
      // Centered on the whole page
      expect(only!.x + only!.w / 2).toBeCloseTo(AREA.x + AREA.w / 2);
      expect(nameSize(sheet(1, perPage))).toBe(nameSize(sheet(perPage, perPage)));
    }
    // Two square screens go side by side, as with two per page; three of four keep the grid
    for (const perPage of [3, 4]) {
      const [first, second] = pictures(sheet(2, perPage));
      expect(second!.y).toBeCloseTo(first!.y);
      expect(second!.x).toBeGreaterThan(first!.x + first!.w);
    }
    expect(pictures(sheet(3, 4))).toEqual(pictures(sheet(4, 4)).slice(0, 3));
  });

  it('puts two wide screens above each other and two tall ones side by side', () => {
    const boxes = (aspect: number) =>
      screensSheet(measure, [entry('a', aspect), entry('b', aspect)], 2).items.flatMap((i) =>
        i.kind === 'image' ? [i.box] : [],
      );
    const wide = boxes(8);
    expect(wide[1]!.y).toBeGreaterThan(wide[0]!.y);
    const tall = boxes(0.5);
    expect(tall[1]!.x).toBeGreaterThan(tall[0]!.x);
  });
});

describe('splitRows', () => {
  it('keeps a table that fits in one piece', () => {
    expect(splitRows(5, 5, 20)).toEqual([5]);
    expect(splitRows(1, 1, 20)).toEqual([1]);
  });

  it('never leaves a single row on a page', () => {
    expect(splitRows(11, 10, 20)).toEqual([9, 2]);
    expect(splitRows(5, 1, 20)).toEqual([0, 5]);
    expect(splitRows(3, 2, 20)).toEqual([0, 3]);
    expect(splitRows(49, 0, 24)).toEqual([0, 24, 23, 2]);
    for (let total = 2; total < 100; total++) {
      for (let first = -1; first < 8; first++) {
        const chunks = splitRows(total, first, 6);
        expect(chunks.reduce((a, b) => a + b, 0)).toBe(total);
        expect(chunks.filter((c) => c === 1)).toEqual([]);
        expect(chunks.slice(1).filter((c) => c < 2 || c > 6)).toEqual([]);
      }
    }
  });
});

describe('canvas layout', () => {
  const canvas = (count: number, width = 23184, height = 2856) => ({
    name: 'Main',
    key: 'k',
    width,
    height,
    rows: Array.from({ length: count }, (_, i) => [`S${i}`, '0, 0', '1 x 1 px', '1 x 1 m', '1 x 1', '1 mm', '1 px']),
  });

  it('puts a few screens on one page with the table at the bottom', () => {
    const [sheet, ...more] = canvasSheets(measure, canvas(4));
    expect(more).toEqual([]);
    expectInside(sheet!);
    expect(planCanvasPage(23184 / 2856, 4).tableY + 5 * 18).toBeCloseTo(AREA.y + AREA.h);
  });

  it('continues a long table with its header and loses no row', () => {
    for (const [count, width, height] of [[30, 23184, 2856], [30, 1000, 1000], [100, 2000, 8000]] as const) {
      const sheets = canvasSheets(measure, canvas(count, width, height));
      expect(sheets.length).toBeGreaterThan(1);
      sheets.forEach(expectInside);
      const all = sheets.flatMap((s) => words(s.items));
      expect(all.filter((t) => /^S\d+$/.test(t))).toHaveLength(count);
      expect(words(sheets[1]!.items)).toEqual(expect.arrayContaining(['Main - screens (continued)', 'Name']));
    }
  });
});

describe('projection surface', () => {
  const sheets = (across: number, down: number, name = 'Wall') => {
    const surface = createDefaultSurface({ name, mode: 'projectors', across, down });
    return surfaceSheets(measure, { spec: getSurfaceSpec(surface, 'metric'), key: 'k', aspect: 4 });
  };

  it('puts a simple surface on one page without a table', () => {
    const surface = createDefaultSurface({ name: 'Wall' });
    const spec = getSurfaceSpec(surface, 'metric');
    const [sheet, ...more] = surfaceSheets(measure, { spec, key: 'k', aspect: 2.5 });
    expect(more).toEqual([]);
    expectInside(sheet!);
    expect(words(sheet!.items)).not.toContain('Name');
  });

  it('keeps every projector, never one alone on a page, and names the continued table', () => {
    for (const [across, down] of [[1, 1], [3, 1], [3, 2], [8, 2], [8, 8]] as const) {
      const all = sheets(across, down);
      all.forEach(expectInside);
      const rows = all.map((s) => words(s.items).filter((t) => /^PJ \d+$/.test(t)).length);
      expect(rows.reduce((a, b) => a + b, 0)).toBe(across * down);
      if (across * down > 1) expect(rows.filter((n) => n === 1)).toEqual([]);
      for (const sheet of all.slice(1)) {
        expect(words(sheet.items)).toEqual(expect.arrayContaining(['Wall - projectors (continued)', 'Name']));
      }
    }
  });

  it('cuts a long name in the caption', () => {
    const caption = projectorsCaption(measure, 'WIDE '.repeat(80), true);
    expect(caption).toMatch(/^WIDE .*\.\.\. - projectors \(continued\)$/);
    expect(measure(caption, 8.5, true)).toBeLessThanOrEqual(AREA.w - 10);
  });
});

describe('delivery specification', () => {
  const spec = createDefaultDeliverySpec();

  it('links the test pictures only with a web address', () => {
    const linked = (text: string, url: string) =>
      specSheets(measure, spec, text, url)
        .flatMap((s) => texts(s.items))
        .filter((t) => t.link === url.trim() && url.trim() !== '')
        .map((t) => t.text);
    expect(linked('Pixel Grids', ' https://example.com/a ')).toContain('Pixel Grids');
    expect(linked('', 'http://example.com/a')).toContain('http://example.com/a');
    expect(linked('Pixel Grids', 'example.com')).toEqual([]);
    expect(specSheets(measure, spec, 'Pixel Grids', 'ftp://x').flatMap((s) => words(s.items))).not.toContain(
      'Download -',
    );
  });

  it('writes link annotations percent encoded and keeps the typed text', () => {
    const typed = 'https://example.com/\u043f\u0443\u0442\u044c';
    const href = 'https://example.com/%D0%BF%D1%83%D1%82%D1%8C';
    const fields = [
      { ...spec.fields[0]!, enabled: true, value: '', url: typed },
      { ...spec.fields[1]!, enabled: true, value: '', url: 'www.example.com' },
    ];
    const items = specSheets(measure, { ...spec, fields }, '', typed).flatMap((s) => texts(s.items));
    expect(items.filter((t) => t.text === typed).map((t) => t.link)).toEqual([href, href]);
    expect(items.find((t) => t.text === 'www.example.com')?.link).toBeUndefined();
  });

  it('continues a long specification without losing a line', () => {
    const comments = Array.from({ length: 80 }, (_, i) => `line ${i}`).join('\n');
    const sheets = specSheets(measure, { ...spec, comments }, 'Pixel Grids', 'https://example.com');
    expect(sheets.length).toBeGreaterThan(2);
    sheets.forEach(expectInside);
    const all = sheets.flatMap((s) => words(s.items));
    expect(all.filter((t) => t.startsWith('line '))).toHaveLength(80);
    expect(all).toContain('Download -');
  });
});

describe('cover', () => {
  const box = { x: 0, y: 0, w: 800, h: 300 };

  it('places up to four pictures without cropping or overlap', () => {
    const shapes = [16 / 9, 16 / 9, 4 / 3, 0.5, 6];
    for (let n = 0; n <= 4; n++) {
      for (let from = 0; from < shapes.length; from++) {
        const aspects = Array.from({ length: n }, (_, i) => shapes[(from + i) % shapes.length]!);
        const boxes = arrangePictures(box, aspects, 10);
        expect(boxes).toHaveLength(n);
        boxes.forEach((b, i) => {
          expect(b.w / b.h).toBeCloseTo(aspects[i]!);
          expect(b.x).toBeGreaterThanOrEqual(-0.01);
          expect(b.y).toBeGreaterThanOrEqual(-0.01);
          expect(b.x + b.w).toBeLessThanOrEqual(box.w + 0.01);
          expect(b.y + b.h).toBeLessThanOrEqual(box.h + 0.01);
          for (const o of boxes.slice(i + 1)) {
            expect(o.x >= b.x + b.w || o.y >= b.y + b.h).toBe(true);
          }
        });
      }
    }
  });

  it('keeps a very tall picture visible next to very wide ones', () => {
    const aspects = [20, 1 / 20, 16 / 9, 16 / 9];
    const boxes = arrangePictures(AREA, aspects, 10);
    // 1:20 cannot be wider than the height of the page divided by 20
    boxes.forEach((b, i) => {
      expect(b.w / b.h).toBeCloseTo(aspects[i]!);
      expect(Math.min(b.w, b.h)).toBeGreaterThan(15);
      expect(b.x + b.w).toBeLessThanOrEqual(AREA.x + AREA.w + 0.01);
      expect(b.y + b.h).toBeLessThanOrEqual(AREA.y + AREA.h + 0.01);
      for (const o of boxes.slice(i + 1)) expect(o.x >= b.x + b.w || o.y >= b.y + b.h).toBe(true);
    });
  });

  it('gives a long project name a second line before it is cut', () => {
    const name = 'A long project name '.repeat(5).trim();
    const lines = (projectName: string) =>
      words(coverSheet(measure, 'title', [], { ...meta, projectName, date: '' }).items);
    expect(lines(name)).toHaveLength(2);
    expect(lines(name).join(' ')).toBe(name);
    expect(lines('word '.repeat(100))[1]!.endsWith('...')).toBe(true);
  });

  it('is a clean title page without pictures and a placeholder for a missing full page picture', () => {
    const title = coverSheet(measure, 'title', [], { ...meta, date: '2026-08-14' });
    expect(words(title.items)).toEqual(['Launch', '14 Aug 2026']);
    expect(title.framed).toBe(true);
    const full = coverSheet(measure, 'full', [], meta);
    expect(full.framed).toBe(false);
    expect(words(full.items)).toEqual(['Add a picture for the full page cover']);
  });
});
