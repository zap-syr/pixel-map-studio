/** The wheel over the PDF preview. There is no DOM and no pdf.js here: nothing is drawn, only the zoom is told. */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createPdfPagesView } from './pdfPagesView';

vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  GlobalWorkerOptions: {},
  PDFWorker: class {
    promise = Promise.resolve();
    destroy = () => {};
  },
  getDocument: () => {},
}));
vi.mock('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url', () => ({ default: '' }));

beforeAll(() => {
  vi.stubGlobal('window', { addEventListener: () => {} });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = () => {};
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

/** A view at 100%: `turn` sends it one wheel event and returns the zoom after it. */
function openView() {
  let wheel: ((e: unknown) => void) | undefined;
  const scroller = {
    addEventListener: (type: string, listener: (e: unknown) => void) => {
      if (type === 'wheel') wheel = listener;
    },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
  };
  let zoom = 1;
  createPdfPagesView(scroller as unknown as HTMLDivElement, {} as HTMLDivElement, {
    onState: (state) => (zoom = state.zoom),
    onPainted: () => {},
    onError: () => {},
  });
  let at = 0;
  return (deltaY: number, wheelDeltaY: number, keys: { ctrlKey?: boolean; metaKey?: boolean }) => {
    // Far enough apart to be gestures of their own
    at += 1000;
    wheel?.({
      deltaX: 0,
      deltaY,
      deltaMode: 0,
      wheelDeltaX: 0,
      wheelDeltaY,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      timeStamp: at,
      clientX: 0,
      clientY: 0,
      preventDefault: () => {},
      ...keys,
    });
    return zoom;
  };
}

describe('the wheel over the PDF preview', () => {
  it('takes one step of the viewports per notch of a mouse', () => {
    const turn = openView();
    expect(turn(-100, 120, { ctrlKey: true })).toBeCloseTo(1.1);
    expect(turn(100, -120, { metaKey: true })).toBeCloseTo(1);
  });

  it('follows a pinch and two fingers by how far they moved', () => {
    expect(openView()(-10, 120, { ctrlKey: true })).toBeCloseTo(Math.exp(0.1));
    expect(openView()(-20, 20, { ctrlKey: true })).toBeCloseTo(Math.exp(0.2));
  });

  it('is left to the scrolling without Ctrl or Cmd', () => {
    expect(openView()(-100, 120, {})).toBe(1);
  });
});
