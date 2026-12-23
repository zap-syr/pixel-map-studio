import { createAbortError } from '../lib/latestRunner';
import { preloadPatternLogos } from '../lib/logoImage';
import {
  canvasImageKey,
  createSizedCache,
  isScreenImageOpaque,
  isSlowPng,
  screenImageKey,
  surfaceImageKey,
} from '../lib/pdfImages';
import {
  flattenImage,
  renderCanvasImage,
  renderPatternImage,
  renderSurfaceImage,
  type RenderedImage,
} from '../lib/renderImages';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';
import { getPrintImageSide, planPdfPages, surfaceImageId } from './pdfLayout';
import type { PdfWorkerRequest, PdfWorkerResponse } from './pdfWorker';

export interface PdfBuildInput {
  options: PdfExportOptions;
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  surfaces: readonly SurfaceConfig[];
}

export interface PdfBuilder {
  /** Renders the selected content and produces the PDF file. */
  build: (input: PdfBuildInput, signal: AbortSignal) => Promise<Blob>;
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

  /** Logo and frame uploads with an alpha channel lie on the white page: flattening them looks the same. */
  async function flattenUpload(dataUrl: string): Promise<string> {
    if (!isSlowPng(dataUrl)) return dataUrl;
    const image = await cached(`upload:${dataUrl}`, async () => ({
      dataUrl: await flattenImage(dataUrl),
      width: 0,
      height: 0,
    }));
    return image.dataUrl;
  }

  async function prepare(input: PdfBuildInput, signal: AbortSignal): Promise<PdfWorkerRequest> {
    const { options, patterns, canvases, surfaces } = input;
    const checkAborted = () => {
      if (signal.aborted) throw createAbortError();
    };
    const plan = planPdfPages(options, patterns, canvases, surfaces);
    if (plan.length === 0) throw new Error('Nothing is selected for the export');

    const maxSide = getPrintImageSide(options.paperSize);
    const hasFrame = Boolean(options.customFrameDataUrl);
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
          const opaque = isScreenImageOpaque(p, hasFrame);
          await add(p.id, screenImageKey(p, maxSide, opaque), () => renderPatternImage(p, maxSide, opaque));
        }
      } else if (page.kind === 'canvas') {
        const { canvas } = page;
        await add(canvas.id, canvasImageKey(canvas, patterns, maxSide), () =>
          renderCanvasImage(canvas, patterns, maxSide),
        );
      } else if (page.kind === 'surface') {
        const { surface } = page;
        await add(surfaceImageId(surface.id), surfaceImageKey(surface, maxSide), () =>
          renderSurfaceImage(surface, maxSide),
        );
      }
    }

    const logo = options.metadata.companyLogoUrl;
    const frame = options.customFrameDataUrl;
    const request: PdfWorkerRequest = {
      options: {
        ...options,
        customFrameDataUrl: frame && (await flattenUpload(frame)),
        // Over a custom frame the logo must stay transparent
        metadata: { ...options.metadata, companyLogoUrl: logo && !frame ? await flattenUpload(logo) : logo },
      },
      patterns,
      canvases,
      surfaces,
      images,
    };
    checkAborted();
    return request;
  }

  function write(request: PdfWorkerRequest, signal: AbortSignal): Promise<Blob> {
    worker ??= new Worker(new URL('./pdfWorker.ts', import.meta.url), { type: 'module' });
    const running = worker;
    return new Promise<Blob>((resolve, reject) => {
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
        if ('blob' in event.data) resolve(event.data.blob);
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
