/** The room own fields get on the sheet, measured with the font that is printed. */
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import { beforeAll, describe, expect, it } from 'vitest';
import { createCustomPage, createPagePicture } from '../../lib/customPages';
import type { PagePicture } from '../../types/customPage';
import { printedWidth, type EmbeddedFont } from '../pdfFontWidth';
import { customSheet, hiddenKey } from './custom';
import { AREA, type Measure, type Sheet } from './sheet';

let measure: Measure;

beforeAll(async () => {
  pdfMake.addVirtualFileSystem(vfs as never);
  const probe = pdfMake.createPdf({ content: [] }) as unknown as {
    getStream: () => Promise<{ provideFont: (family: string, bold: boolean, italics: boolean) => EmbeddedFont }>;
  };
  const document = await probe.getStream();
  const regular = document.provideFont('Roboto', false, false);
  const bold = document.provideFont('Roboto', true, false);
  measure = (text, size, isBold) => printedWidth(isBold ? bold : regular, text, size);
});

const picture = (id: string, fields: Array<[string, string]>, screen = true): PagePicture => ({
  ...createPagePicture({ id, fileName: `${id}.png`, width: 3840, height: 1920, dataUrl: 'data:x' }),
  ...(screen && { size: { w: 10, h: 5 }, panelSize: { w: 500, h: 500 }, panelRes: { w: 192, h: 192 } }),
  fields: fields.map(([name, value], i) => ({ id: `f${i}`, name, value })),
});

const sheetOf = (pictures: PagePicture[]): Sheet =>
  customSheet(measure, { ...createCustomPage('p'), pictures }, () => true, 'metric');

const hiddenOf = (sheet: Sheet) => Object.values(sheet.hiddenBlocks ?? {}).reduce((a, b) => a + b, 0);
const printed = (sheet: Sheet) => sheet.items.flatMap((i) => (i.kind === 'text' ? [i.text] : [])).join(' ');

/** Words of capitals, `length` characters in all. */
const capitals = (length: number) => 'WIDE CAPITALS OF A CONTACT '.repeat(20).slice(0, length).trim();

const examples: Record<string, (count: number) => PagePicture[]> = {
  'two values of 95 capitals': (count) =>
    Array.from({ length: count }, (_, i) =>
      picture(`p${i}`, [
        ['Signal', capitals(95)],
        ['Contact', capitals(95)],
      ]),
    ),
  'eight fields of 60 characters': (count) =>
    Array.from({ length: count }, (_, i) =>
      picture(`p${i}`, Array.from({ length: 8 }, (_, f) => [`Field ${f}`, 'a value of sixty characters, '.repeat(3).slice(0, 60)])),
    ),
  'one field of 60 characters': (count) =>
    Array.from({ length: count }, (_, i) => picture(`p${i}`, [['Signal', capitals(60)]])),
};

describe('own fields on the sheet', () => {
  it.each(Object.keys(examples))('hides nothing of %s with one picture', (name) => {
    const sheet = sheetOf(examples[name]!(1));
    expect(hiddenOf(sheet)).toBe(0);
    expect(printed(sheet)).not.toContain('more');
  });

  // With two to four pictures a cell is small: eight long fields are cut there, but still all shown
  it.each(Object.keys(examples))('hides nothing of %s with 1 to 4 pictures', (name) => {
    for (const count of [1, 2, 3, 4]) {
      const sheet = sheetOf(examples[name]!(count));
      expect([count, hiddenOf(sheet)]).toEqual([count, 0]);
      for (const item of sheet.items) {
        if (item.kind === 'text') expect(item.y).toBeLessThanOrEqual(AREA.y + AREA.h);
        if (item.kind === 'image') expect(item.box.h).toBeGreaterThan(30);
      }
    }
  });

  it('prints the two long values in full beside one picture', () => {
    const sheet = sheetOf(examples['two values of 95 capitals']!(1));
    expect(printed(sheet)).not.toContain('...');
  });

  it('keeps room for the picture below any amount of data', () => {
    const many = Array.from({ length: 100 }, (_, i): [string, string] => [`Field ${i}`, capitals(95)]);
    const sheet = sheetOf([picture('a', many)]);
    const slot = sheet.items.find((i) => i.kind === 'image');
    // A 2 : 1 picture as high as the least slot, or nearly: at least a quarter of the content height
    expect(slot?.kind === 'image' ? slot.box.h : 0).toBeGreaterThanOrEqual(AREA.h * 0.29);
  });

  it('never hides a field that a layout with cut values would show', () => {
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    for (let run = 0; run < 40; run++) {
      const count = 1 + random(4);
      const pictures = Array.from({ length: count }, (_, i) =>
        picture(
          `p${i}`,
          Array.from({ length: random(30) }, () => [capitals(1 + random(40)), capitals(1 + random(100))]),
          random(2) === 0,
        ),
      );
      // Texts of one letter fill the same cells as cut ones
      const short = pictures.map((p) => ({ ...p, fields: p.fields.map((f) => ({ ...f, name: 'n', value: 'v' })) }));
      const long = sheetOf(pictures);
      expect([run, hiddenOf(long) <= hiddenOf(sheetOf(short))]).toEqual([run, true]);
      for (const p of pictures) {
        const hidden = long.hiddenBlocks?.[hiddenKey('p', p.id)] ?? 0;
        if (hidden > 0) expect(printed(long)).toContain(`+${hidden} more`);
      }
    }
  }, 30_000);
});
