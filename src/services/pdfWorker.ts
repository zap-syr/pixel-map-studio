/**
 * Web worker: lays out and writes the PDF with pdfmake, so typing does not stutter meanwhile. The document
 * definition is built here because it holds functions (header, footer), which cannot be posted.
 */
import pdfMake from 'pdfmake/build/pdfmake';
import vfs from 'pdfmake/build/vfs_fonts';
import type { RenderedImage } from '../lib/renderImages';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { buildDocumentDefinition } from './PdfGenerator';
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

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const { options, patterns, canvases, surfaces, images } = event.data;
  let response: PdfWorkerResponse;
  try {
    const plan = planPdfPages(options, patterns, canvases, surfaces);
    const blob = await pdfMake.createPdf(buildDocumentDefinition(options, plan, patterns, images)).getBlob();
    response = { blob };
  } catch (err) {
    response = { error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(response);
};
