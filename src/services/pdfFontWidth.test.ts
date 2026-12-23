import { describe, expect, it } from 'vitest';
import { printedWidth, type EmbeddedFont } from './pdfFontWidth';

/** 2000 units per em, a missing-glyph box of 900 units; every character measured as 400 thousandths. */
const face: EmbeddedFont = {
  scale: 0.5,
  font: {
    layout: (text) => ({ glyphs: Array.from(text, (letter) => ({ id: letter.codePointAt(0)! < 128 ? 1 : 0 })) }),
    getGlyph: () => ({ advanceWidth: 900 }),
  },
  widthOfString: (text, size) => Array.from(text).length * 0.4 * size,
};

describe('printedWidth', () => {
  it('is the font width for characters with a glyph', () => {
    expect(printedWidth(face, 'abc', 10)).toBeCloseTo(12);
  });

  it('adds what the missing-glyph box is printed wider by, once per glyph', () => {
    // Each box: (900 - 450) thousandths more
    expect(printedWidth(face, 'a\u6f22\u{1f600}', 10)).toBeCloseTo(12 + 2 * 4.5);
  });
});
