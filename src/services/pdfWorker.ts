/**
 * Web worker: lays out and writes the PDF with pdfmake, so typing does not stutter meanwhile.
 */
import pdfMake from 'pdfmake/build/pdfmake';
import type { RenderedImage } from '../lib/renderImages';
import type { CablingSetup } from '../types/cabling';
import type { CanvasProject } from '../types/canvas';
import type { CustomPage } from '../types/customPage';
import type { OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { loadFont } from './pdfFont';
import { buildDocumentDefinition, type PdfFont } from './PdfGenerator';
import { planPdfPages } from './pdfLayout';
import type { Sheet } from './pdfPages/sheet';

export interface PdfWorkerRequest {
  options: PdfExportOptions;
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  surfaces: readonly SurfaceConfig[];
  /** Without picture data: the pictures are among the images. */
  customPages: readonly CustomPage[];
  outputMaps: readonly OutputMap[];
  cabling?: CablingSetup;
  images: Map<string, RenderedImage>;
}

export interface PdfOutput {
  blob: Blob;
  /** Index of the first page of each custom page, by its id. */
  pageStarts: Record<string, number>;
  /** Data blocks that did not fit on a custom page, by `hiddenKey`. */
  hiddenBlocks: Record<string, number>;
}

export type PdfWorkerResponse = PdfOutput | { error: string };

let font: Promise<PdfFont> | null = null;

self.onmessage = async (event: MessageEvent<PdfWorkerRequest>) => {
  const { options, patterns, canvases, surfaces, customPages, outputMaps, cabling, images } = event.data;
  let response: PdfWorkerResponse;
  try {
    font ??= loadFont();
    const plan = planPdfPages(options, patterns, canvases, surfaces, customPages, outputMaps, cabling);
    const pageStarts: Record<string, number> = {};
    const hiddenBlocks: Record<string, number> = {};
    const onSheets = (sheets: readonly Sheet[]) => {
      sheets.forEach((sheet, i) => {
        if (sheet.pageId !== undefined) pageStarts[sheet.pageId] ??= i;
        Object.assign(hiddenBlocks, sheet.hiddenBlocks);
      });
    };
    const definition = buildDocumentDefinition(options, plan, patterns, images, await font, onSheets, cabling);
    response = { blob: await pdfMake.createPdf(definition).getBlob(), pageStarts, hiddenBlocks };
  } catch (err) {
    response = { error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(response);
};
