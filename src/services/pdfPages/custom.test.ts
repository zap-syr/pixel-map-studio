import { describe, expect, it } from 'vitest';
import { createCustomPage, createPagePicture } from '../../lib/customPages';
import type { PagePicture } from '../../types/customPage';
import { customSheet, hiddenKey } from './custom';
import { AREA, type Measure, type PageItem } from './sheet';

const measure: Measure = (text, size) => text.length * size * 0.55;

const picture = (id: string, width: number, height: number, fields = 0, name = 'Field'): PagePicture => ({
  ...createPagePicture({ id, fileName: `${id}.png`, width, height, dataUrl: '' }),
  fields: Array.from({ length: fields }, (_, i) => ({ id: `f${i}`, name: `${name} ${i}`, value: `Value ${i}` })),
});

const texts = (items: readonly PageItem[]) => items.flatMap((i) => (i.kind === 'text' ? [i.text] : []));

const sheetOf = (pictures: PagePicture[], found = true, loading = false) =>
  customSheet(measure, { ...createCustomPage('page'), titleKind: 'mask', pictures }, () => found, 'metric', loading);

describe('customSheet', () => {
  it('titles the page and prints the data of every picture, also when two are equal', () => {
    const sheet = sheetOf([picture('a', 100, 50), picture('b', 100, 50)]);
    expect([sheet.title, sheet.pageId]).toEqual(['Screen Mask', 'page']);
    expect(texts(sheet.items).filter((t) => t === '100 x 50 px')).toHaveLength(2);
    expect(sheet.items.filter((i) => i.kind === 'image')).toHaveLength(2);
    expect(sheet.items.filter((i) => i.kind === 'rect')).toHaveLength(2);
  });

  it('marks the place of a picture that is missing or still loading', () => {
    const sheet = sheetOf([picture('a', 100, 50)], false);
    expect(sheet.items.some((i) => i.kind === 'image')).toBe(false);
    expect(texts(sheet.items)).toContain('Picture file is missing');
    expect(texts(sheetOf([picture('a', 100, 50)], false, true).items)).toContain('Picture is loading');
  });

  it('gives long names room before it cuts them', () => {
    const name = 'Distance from the stage edge';
    for (const count of [1, 4]) {
      const pictures = Array.from({ length: count }, (_, i) => picture(`p${i}`, 1600, 900, 4, name));
      const printed = texts(sheetOf(pictures).items);
      expect(printed.filter((t) => t.includes('...'))).toEqual([]);
      // Whole, on one line or two
      expect(printed.join(' ')).toContain('edge 3');
    }
  });

  it('counts what does not fit', () => {
    const sheet = sheetOf([picture('a', 1000, 1000, 100)]);
    const hidden = sheet.hiddenBlocks?.[hiddenKey('page', 'a')] ?? 0;
    expect(hidden).toBeGreaterThan(0);
    expect(texts(sheet.items)).toContain(`+${hidden} more`);
    expect(sheetOf([picture('a', 100, 50)]).hiddenBlocks).toEqual({ 'page/a': 0 });
  });

  it.each([1, 2, 3, 4])('keeps %i pictures with many fields inside the page', (count) => {
    for (const [width, height] of [[1000, 1000], [4000, 200], [200, 4000]] as const) {
      for (const name of ['Field', 'A very long name of an own field that goes on']) {
        const pictures = Array.from({ length: count }, (_, i) => picture(`p${i}`, width, height, 100, name));
        const sheet = sheetOf(pictures);
        for (const item of sheet.items) {
          if (item.kind === 'text') expect(item.y).toBeLessThanOrEqual(AREA.y + AREA.h);
          if (item.kind !== 'image') continue;
          // Very long pictures are thin, but never squeezed to nothing by the data
          expect(Math.max(item.box.w, item.box.h)).toBeGreaterThan(60);
          expect(item.box.y + item.box.h).toBeLessThanOrEqual(AREA.y + AREA.h + 0.01);
        }
        expect(texts(sheet.items).some((t) => /^\+\d+ more$/.test(t))).toBe(true);
      }
    }
  });
});
