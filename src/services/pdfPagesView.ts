/**
 * Draws a PDF as a column of canvases with pdf.js. The DOM inside `content` belongs to this module: a new
 * document is painted off screen and swapped in at once, so the old pages stay until the new ones are ready.
 */
import {
  GlobalWorkerOptions,
  PDFWorker,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFPageProxy,
  type RenderTask,
} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { getWheelPlatform } from '../components/ui/textHelpers';
import {
  MAX_PDF_ZOOM,
  MIN_PDF_ZOOM,
  PAGE_GAP,
  clampScroll,
  currentPage,
  fitWidthZoom,
  layoutPages,
  scrollAfterZoom,
  visiblePageRange,
  type PageSize,
  type PagesLayout,
} from '../lib/pdfView';
import { listenSafariPinch } from '../lib/safariPinch';
import { clampScale } from '../lib/viewZoom';
import { createWheelReader } from '../lib/wheelInput';
import { appSettings } from '../store/appSettingsStore';

GlobalWorkerOptions.workerSrc = workerUrl;

/** Upper bound of the backing store of one page, for high zoom on HiDPI screens. */
const MAX_PAGE_PIXELS = 16_000_000;

export interface PagesViewState {
  page: number;
  pageCount: number;
  /** 1 = 100%. */
  zoom: number;
  fit: boolean;
}

interface PagesViewOptions {
  onState: (state: PagesViewState) => void;
  /** The document given to `setDocument` is on screen. */
  onPainted: () => void;
  onError: (message: string) => void;
}

export interface PdfPagesView {
  setDocument: (file: Blob) => void;
  /** Removes the pages; zoom and scroll position are kept for the next document. */
  clear: () => void;
  zoomBy: (factor: number) => void;
  /** An exact zoom, or 'fit' to follow the width of the view. */
  setZoom: (zoom: number | 'fit') => void;
  /** Scrolls the page with this index to the top of the view. */
  showPage: (index: number) => void;
  destroy: () => void;
}

interface PageRender {
  canvas: HTMLCanvasElement;
  task: RenderTask;
}

interface Slot {
  element: HTMLDivElement;
  canvas: HTMLCanvasElement | null;
  job: PageRender | null;
}

interface Shown {
  task: PDFDocumentLoadingTask;
  pages: PDFPageProxy[];
  sizes: PageSize[];
  layout: PagesLayout;
  zoom: number;
  slots: Slot[];
}

/** Frees the backing store at once instead of waiting for the garbage collector. */
function release(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/** Backing store width of a page shown `cssWidth` wide, sharp on HiDPI screens. */
function pixelWidth(size: PageSize, cssWidth: number): number {
  const wanted = cssWidth * (window.devicePixelRatio || 1);
  const limit = Math.sqrt((MAX_PAGE_PIXELS * size.width) / size.height);
  return Math.max(1, Math.floor(Math.min(wanted, limit)));
}

function renderPage(page: PDFPageProxy, size: PageSize, cssWidth: number): PageRender {
  const viewport = page.getViewport({ scale: pixelWidth(size, cssWidth) / size.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  canvas.className = 'block size-full';
  return { canvas, task: page.render({ canvas, viewport }) };
}

function createSlot(index: number, count: number): Slot {
  const element = document.createElement('div');
  element.className = 'absolute overflow-hidden bg-white shadow-popover';
  element.setAttribute('role', 'img');
  element.setAttribute('aria-label', `Page ${index + 1} of ${count}`);
  return { element, canvas: null, job: null };
}

export function createPdfPagesView(
  scroller: HTMLDivElement,
  content: HTMLDivElement,
  { onState, onPainted, onError }: PagesViewOptions,
): PdfPagesView {
  const worker = new PDFWorker();
  // Closing the view before the worker started rejects this promise; nothing else listens to it
  worker.promise.catch(() => {});
  let shown: Shown | null = null;
  let loading: PDFDocumentLoadingTask | null = null;
  let generation = 0;
  let mode: number | 'fit' = 'fit';
  let zoom = 1;
  let savedScroll = 0;
  let lastState = '';

  const targetZoom = (sizes: readonly PageSize[]) =>
    mode === 'fit' ? fitWidthZoom(sizes, scroller.clientWidth) : mode;

  const emit = () => {
    const state: PagesViewState = {
      page: shown ? currentPage(shown.layout, scroller.scrollTop, scroller.clientHeight) : 0,
      pageCount: shown?.pages.length ?? 0,
      zoom,
      fit: mode === 'fit',
    };
    const text = JSON.stringify(state);
    if (text === lastState) return;
    lastState = text;
    onState(state);
  };

  const place = (slots: readonly Slot[], layout: PagesLayout) => {
    content.style.width = `${layout.width}px`;
    content.style.height = `${layout.height}px`;
    slots.forEach((slot, i) => {
      const box = layout.pages[i];
      if (!box) return;
      slot.element.style.top = `${box.top}px`;
      slot.element.style.left = `calc(50% - ${box.width / 2}px)`;
      slot.element.style.width = `${box.width}px`;
      slot.element.style.height = `${box.height}px`;
    });
  };

  const dropJob = (slot: Slot) => {
    if (!slot.job) return;
    slot.job.task.cancel();
    release(slot.job.canvas);
    slot.job = null;
  };

  const emptySlot = (slot: Slot) => {
    dropJob(slot);
    release(slot.canvas);
    slot.canvas = null;
    slot.element.replaceChildren();
  };

  const putCanvas = (slot: Slot, canvas: HTMLCanvasElement) => {
    slot.element.replaceChildren(canvas);
    release(slot.canvas);
    slot.canvas = canvas;
  };

  const reportError = (error: unknown) => {
    if (error instanceof Error && error.name === 'RenderingCancelledException') return;
    onError(error instanceof Error ? error.message : 'The preview could not be drawn.');
  };

  /** Renders the pages near the view that are missing or have the wrong resolution, frees the far ones. */
  const update = () => {
    if (!shown) return emit();
    const { pages, sizes, layout, slots } = shown;
    const range = visiblePageRange(layout, scroller.scrollTop, scroller.clientHeight);
    slots.forEach((slot, i) => {
      const page = pages[i];
      const size = sizes[i];
      const box = layout.pages[i];
      if (!page || !size || !box) return;
      if (!range || i < range.first || i > range.last) return emptySlot(slot);
      const width = pixelWidth(size, box.width);
      const near = (canvas: HTMLCanvasElement) => Math.abs(canvas.width - width) <= 1;
      if (slot.job ? near(slot.job.canvas) : slot.canvas && near(slot.canvas)) return;
      dropJob(slot);
      const job = renderPage(page, size, box.width);
      slot.job = job;
      job.task.promise.then(
        () => {
          if (slot.job !== job) return;
          slot.job = null;
          putCanvas(slot, job.canvas);
        },
        (error: unknown) => {
          if (slot.job !== job) return;
          dropJob(slot);
          reportError(error);
        },
      );
    });
    emit();
  };

  /** Lays the pages out again at the current zoom mode, keeping the point at `anchor` in place. */
  const relayout = (anchor?: { x: number; y: number }) => {
    if (!shown) {
      if (mode !== 'fit') zoom = mode;
      return emit();
    }
    const at = anchor ?? { x: scroller.clientWidth / 2, y: scroller.clientHeight / 2 };
    const next = targetZoom(shown.sizes);
    const layout = layoutPages(shown.sizes, next);
    const top = scroller.scrollTop === 0 ? 0 : scrollAfterZoom(shown.layout, layout, scroller.scrollTop, at.y);
    const oldWidth = Math.max(shown.layout.width, scroller.clientWidth);
    const newWidth = Math.max(layout.width, scroller.clientWidth);
    const left = (scroller.scrollLeft + at.x - oldWidth / 2) * (next / shown.zoom) + newWidth / 2 - at.x;
    zoom = shown.zoom = next;
    shown.layout = layout;
    // The old canvases are stretched to the new size until the sharp ones are ready
    place(shown.slots, layout);
    scroller.scrollTop = clampScroll(top, layout.height, scroller.clientHeight);
    scroller.scrollLeft = clampScroll(left, newWidth, scroller.clientWidth);
    update();
  };

  async function load(file: Blob, mine: number): Promise<void> {
    const data = new Uint8Array(await file.arrayBuffer());
    if (mine !== generation) return;
    const task = getDocument({ data, worker });
    loading = task;
    const stale = () => mine !== generation;
    const renders: PageRender[] = [];
    try {
      const pdf = await task.promise;
      const pages = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) => pdf.getPage(i + 1)));
      if (stale()) return;
      const sizes = pages.map((p) => {
        const { width, height } = p.getViewport({ scale: 1 });
        return { width, height };
      });

      // Paint what will be visible before touching the screen
      const draft = layoutPages(sizes, targetZoom(sizes));
      const range = visiblePageRange(draft, shown ? scroller.scrollTop : savedScroll, scroller.clientHeight);
      const painted = new Map<number, HTMLCanvasElement>();
      for (let i = range?.first ?? 0; range && i <= range.last; i++) {
        const page = pages[i];
        const size = sizes[i];
        const box = draft.pages[i];
        if (!page || !size || !box) continue;
        const job = renderPage(page, size, box.width);
        renders.push(job);
        await job.task.promise;
        if (stale()) return;
        painted.set(i, job.canvas);
      }

      // Zoom and scroll may have changed while painting: read them again
      const nextZoom = targetZoom(sizes);
      const layout = layoutPages(sizes, nextZoom);
      const scrollTop = shown ? scroller.scrollTop : savedScroll;
      const top = shown && scrollTop > 0 ? scrollAfterZoom(shown.layout, layout, scrollTop, 0) : scrollTop;
      const slots = pages.map((_, i) => createSlot(i, pages.length));
      slots.forEach((slot, i) => {
        const canvas = painted.get(i);
        if (canvas) putCanvas(slot, canvas);
      });

      const previous = shown;
      zoom = nextZoom;
      shown = { task, pages, sizes, layout, zoom: nextZoom, slots };
      loading = null;
      place(slots, layout);
      content.replaceChildren(...slots.map((s) => s.element));
      scroller.scrollTop = clampScroll(top, layout.height, scroller.clientHeight);
      previous?.slots.forEach(emptySlot);
      void previous?.task.destroy();
      update();
      onPainted();
    } catch (error) {
      if (!stale()) reportError(error);
    } finally {
      if (shown?.task !== task) {
        for (const r of renders) {
          r.task.cancel();
          release(r.canvas);
        }
        if (loading === task) loading = null;
        void task.destroy();
      }
    }
  }

  const stopLoading = () => {
    generation++;
    void loading?.destroy();
    loading = null;
  };

  const clear = () => {
    stopLoading();
    if (!shown) return;
    savedScroll = scroller.scrollTop;
    shown.slots.forEach(emptySlot);
    void shown.task.destroy();
    shown = null;
    content.replaceChildren();
    content.style.width = '';
    content.style.height = '';
    emit();
  };

  const zoomBy = (factor: number, anchor?: { x: number; y: number }) => {
    mode = clampScale(zoom * factor, Math.min(MIN_PDF_ZOOM, zoom), Math.max(MAX_PDF_ZOOM, zoom));
    relayout(anchor);
  };

  const anchorOf = (point: { clientX: number; clientY: number }) => {
    const rect = scroller.getBoundingClientRect();
    return { x: point.clientX - rect.left, y: point.clientY - rect.top };
  };

  const scrollSetting = () => appSettings.getState().scroll;
  const readWheel = createWheelReader(getWheelPlatform(), scrollSetting);
  const onWheel = (e: WheelEvent) => {
    // Pages scroll by themselves, unless the settings say that a scroll zooms
    if (!e.ctrlKey && !e.metaKey && scrollSetting() !== 'zoom') return;
    // Zoom the pages instead of the whole browser page
    e.preventDefault();
    if (e.ctrlKey && pinch.active()) return;
    // The zoom of the viewports: one step for a notch of a mouse wheel, as much as the fingers moved for a pinch
    const gesture = readWheel(e);
    if (gesture?.kind === 'zoom') zoomBy(gesture.factor, anchorOf(e));
    else if (gesture) {
      scroller.scrollLeft -= gesture.dx;
      scroller.scrollTop -= gesture.dy;
    }
  };
  const pinch = listenSafariPinch(scroller, (step) => zoomBy(step.factor, anchorOf(step)));

  const onScroll = () => update();

  // A frame later: resizing the content inside the callback may toggle a scrollbar and notify it again
  let resizeFrame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(() => {
      if (mode === 'fit') relayout();
      else update();
    });
  });
  observer.observe(scroller);
  scroller.addEventListener('wheel', onWheel, { passive: false });
  scroller.addEventListener('scroll', onScroll, { passive: true });

  return {
    setDocument(file) {
      stopLoading();
      void load(file, generation);
    },
    clear,
    zoomBy,
    setZoom(next) {
      mode = next === 'fit' ? next : clampScale(next, MIN_PDF_ZOOM, MAX_PDF_ZOOM);
      relayout();
    },
    showPage(index) {
      const box = shown?.layout.pages[index];
      if (!shown || !box) return;
      scroller.scrollTop = clampScroll(box.top - PAGE_GAP, shown.layout.height, scroller.clientHeight);
      update();
    },
    destroy() {
      observer.disconnect();
      cancelAnimationFrame(resizeFrame);
      scroller.removeEventListener('wheel', onWheel);
      pinch.stop();
      scroller.removeEventListener('scroll', onScroll);
      clear();
      stopLoading();
      worker.destroy();
    },
  };
}
