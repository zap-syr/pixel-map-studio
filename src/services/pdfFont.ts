/** The font of the PDF and the widths of texts as it prints them. */
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import { printedWidth, type EmbeddedFont } from './pdfFontWidth';
import type { PdfFont } from './PdfGenerator';

pdfMake.addVirtualFileSystem(vfs as never);

/** The part of the pdfkit document behind a pdfmake one that gives access to the embedded fonts. */
interface FontProvider {
  provideFont: (
    family: string,
    bold: boolean,
    italics: boolean,
  ) => EmbeddedFont & { ascender: number };
}

/** The exact widths of the glyphs that are printed: texts are placed and cut by them. */
export async function loadFont(): Promise<PdfFont> {
  const probe = pdfMake.createPdf({ content: [] }) as unknown as { getStream: () => Promise<FontProvider> };
  const document = await probe.getStream();
  const regular = document.provideFont('Roboto', false, false);
  const bold = document.provideFont('Roboto', true, false);
  const face = (isBold: boolean) => (isBold ? bold : regular);
  return {
    measure: (text, size, isBold) => printedWidth(face(isBold), text, size),
    ascent: (isBold) => face(isBold).ascender / 1000,
  };
}
