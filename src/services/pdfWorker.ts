/**
 * Web worker: lays out and writes the PDF with pdfmake, so typing does not stutter meanwhile.
 */
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import type { RenderedImage } from '../lib/renderImages';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { printedWidth, type EmbeddedFont } from './pdfFontWidth';
import { buildDocumentDefinition, type PdfFont } from './PdfGenerator';
import { planPdfPages } from './pdfLayout';

export interface PdfWorkerRequest {
  options: PdfExportOptions;
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  surfaces: readonly SurfaceConfig[];
  images: Map<string, RenderedImage>;
}

export type PdfWorkerResponse = { blob: Blob } | { error: string };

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
async function loadFont(): Promise<PdfFont> {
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

let font: Promise<PdfFont> | null = null;

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const { options, patterns, canvases, surfaces, images } = event.data;
  let response: PdfWorkerResponse;
  try {
    font ??= loadFont();
    const plan = planPdfPages(options, patterns, canvases, surfaces);
    const definition = buildDocumentDefinition(options, plan, patterns, images, await font);
    response = { blob: await pdfMake.createPdf(definition).getBlob() };
  } catch (err) {
    response = { error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(response);
};
