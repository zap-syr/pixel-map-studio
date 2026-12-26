import { cablingDrawingKey } from '../lib/cabling/printImage';
import { getItemRects } from '../lib/canvasCalc';
import { getCanvasExportSize } from '../lib/exportCanvas';
import { createAbortError } from '../lib/latestRunner';
import { preloadPatternLogos } from '../lib/logoImage';
import { canvasImageKey, createSizedCache, pictureImageKey, screenImageKey, surfaceImageKey } from '../lib/pdfImages';
import {
  loadOpaqueImage,
  renderCablingImage,
  renderCanvasImage,
  renderPagePicture,
  renderPatternImage,
  renderSurfaceImage,
  type RenderedImage,
} from '../lib/renderImages';
import type { CablingSetup } from '../types/cabling';
import type { CanvasProject } from '../types/canvas';
import type { CustomPage } from '../types/customPage';
import type { OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { getImageId, getPrintImageSide, LOGO_IMAGE_ID, planPdfPages } from './pdfLayout';
import { planCablingPage } from './pdfPages/cabling';
import { CANVAS_LABEL_PT, planCanvasPage } from './pdfPages/canvas';
import type { PdfOutput, PdfWorkerRequest, PdfWorkerResponse } from './pdfWorker';

export interface PdfBuildInput {
  options: PdfExportOptions;
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  surfaces: readonly SurfaceConfig[];
  customPages: readonly CustomPage[];
  outputMaps: readonly OutputMap[];
  cabling?: CablingSetup;
}

export interface PdfBuilder {
  /** Renders the selected content and produces the PDF file. */
  build: (input: PdfBuildInput, signal: AbortSignal) => Promise<PdfOutput>;
  /** Stops the worker and frees the cached images. */
  dispose: () => void;
}

/** Characters of data URLs kept between builds (about as many bytes). */
const IMAGE_CACHE_SIZE = 96 * 1024 * 1024;

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Keeps the rendered images and the pdfmake worker between builds, so that a text edit only costs the layout
 * of the document.
 */
export function createPdfBuilder(): PdfBuilder {
  const cache = createSizedCache<RenderedImage>(IMAGE_CACHE_SIZE, (img) => img.dataUrl.length);
  let worker: Worker | null = null;

  const stopWorker = () => {
    worker?.terminate();
    worker = null;
  };

  async function cached(key: string, render: () => Promise<RenderedImage>): Promise<RenderedImage> {
    let image = cache.get(key);
    if (!image) {
      image = await render();
      cache.set(key, image);
    }
    return image;
  }

  async function prepare(input: PdfBuildInput, signal: AbortSignal): Promise<PdfWorkerRequest> {
    const { options, patterns, canvases, surfaces, customPages, outputMaps, cabling } = input;
    const checkAborted = () => {
      if (signal.aborted) throw createAbortError();
    };
    const plan = planPdfPages(options, patterns, canvases, surfaces, customPages, outputMaps, cabling);
    if (plan.length === 0) throw new Error('Nothing is selected for the export');

    const maxSide = getPrintImageSide(options.paperSize);
    // Custom logos are decoded asynchronously; drawing needs them ready
    await preloadPatternLogos([...patterns, ...surfaces]);

    const images = new Map<string, RenderedImage>();
    const add = async (id: string, key: string, render: () => Promise<RenderedImage>) => {
      checkAborted();
      const known = cache.get(key);
      images.set(id, known ?? (await cached(key, render)));
      // Rendering blocks: let typing and painting happen between two images
      if (!known) await yieldToUi();
    };
    for (const page of plan) {
      if (page.kind === 'screens') {
        for (const p of page.screens) {
          await add(getImageId('screen', p.id), screenImageKey(p, maxSide), () => renderPatternImage(p, maxSide));
        }
      } else if (page.kind === 'canvas') {
        const { canvas } = page;
        const size = getCanvasExportSize(canvas, patterns);
        // An empty canvas cannot be selected in the dialog; the drawing reports it
        const aspect = size ? size.width / size.height : 1;
        const rows = getItemRects(canvas.items, patterns).length;
        const printedWidth = planCanvasPage(aspect, rows).picture.w;
        const labelSize = size ? (CANVAS_LABEL_PT * size.width) / printedWidth : 0;
        await add(getImageId('canvas', canvas.id), canvasImageKey(canvas, patterns, maxSide, labelSize), () =>
          renderCanvasImage(canvas, patterns, maxSide, labelSize),
        );
      } else if (page.kind === 'surface') {
        const { surface } = page;
        await add(getImageId('surface', surface.id), surfaceImageKey(surface, maxSide, options.units), () =>
          renderSurfaceImage(surface, maxSide, options.units),
        );
      } else if (page.kind === 'cabling' && cabling) {
        const { sections } = planCablingPage(patterns, cabling, page.screen, page.mode, options.units);
        for (const { id, scene, layout, scale } of sections.flatMap((s) => s.drawings)) {
          await add(id, cablingDrawingKey(scene, layout, scale, maxSide), () =>
            renderCablingImage(scene, layout, scale, maxSide),
          );
        }
      } else if (page.kind === 'custom') {
        for (const { id, dataUrl, width, height } of page.page.pictures) {
          // A missing picture has no image: the page says so
          if (!dataUrl) continue;
          await add(getImageId('picture', id), pictureImageKey(id, maxSide), () =>
            renderPagePicture(dataUrl, width, height),
          );
        }
      }
    }

    const logo = options.metadata.companyLogoUrl;
    if (logo) await add(LOGO_IMAGE_ID, `logo:${logo}`, () => loadOpaqueImage(logo));
    checkAborted();
    // The worker gets the pictures as images only; a missing cover picture is left out
    const coverPictures = options.coverPictures.filter((p) => p.dataUrl);
    return {
      options: { ...options, coverPictures },
      patterns,
      canvases,
      surfaces,
      customPages: customPages.map((page) => ({ ...page, pictures: page.pictures.map((p) => ({ ...p, dataUrl: '' })) })),
      outputMaps,
      cabling,
      images,
    };
  }

  function write(request: PdfWorkerRequest, signal: AbortSignal): Promise<PdfOutput> {
    worker ??= new Worker(new URL('./pdfWorker.ts', import.meta.url), { type: 'module' });
    const running = worker;
    return new Promise<PdfOutput>((resolve, reject) => {
      const finish = () => {
        signal.removeEventListener('abort', onAbort);
        running.onmessage = null;
        running.onerror = null;
      };
      // pdfmake cannot be interrupted: stale work is stopped together with its worker
      const onAbort = () => {
        finish();
        stopWorker();
        reject(createAbortError());
      };
      running.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
        finish();
        if ('blob' in event.data) resolve(event.data);
        else reject(new Error(event.data.error));
      };
      running.onerror = () => {
        finish();
        stopWorker();
        reject(new Error('The PDF could not be created.'));
      };
      signal.addEventListener('abort', onAbort);
      running.postMessage(request);
    });
  }

  return {
    async build(input, signal) {
      const request = await prepare(input, signal);
      return write(request, signal);
    },
    dispose() {
      stopWorker();
      cache.clear();
    },
  };
}
