/** The width of a text as a PDF viewer draws it (pure). */

/** What is used of a font embedded by pdfkit. */
export interface EmbeddedFont {
  /** Font units to thousandths of the font size. */
  scale: number;
  font: {
    /** The glyphs that are written for a text; 0 is the one for a character the font lacks. */
    layout: (text: string) => { glyphs: ReadonlyArray<{ id: number }> };
    getGlyph: (id: number) => { advanceWidth: number };
  };
  widthOfString: (text: string, size: number) => number;
}

/**
 * A character without a glyph is printed as the missing-glyph box. pdfkit writes the width of that box into the
 * file in font units instead of thousandths, so viewers advance further than `widthOfString` says.
 */
export function printedWidth(face: EmbeddedFont, text: string, size: number): number {
  const missing = face.font.layout(text).glyphs.filter((g) => g.id === 0).length;
  const box = face.font.getGlyph(0).advanceWidth;
  return face.widthOfString(text, size) + (missing * (box - box * face.scale) * size) / 1000;
}
