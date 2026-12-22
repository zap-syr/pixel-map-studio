/** Geometry of the PDF preview: a centered column of pages (pure, so it can be tested without a DOM). */

/** A page size in PDF points (1/72 inch). */
export interface PageSize {
  width: number;
  height: number;
}

export interface PageBox {
  top: number;
  width: number;
  height: number;
}

export interface PagesLayout {
  pages: PageBox[];
  /** Size of the scrollable content, padding included. */
  width: number;
  height: number;
}

/** CSS pixels per PDF point at 100%. */
export const CSS_PX_PER_PT = 96 / 72;
/** Space around the column and between two pages, in CSS pixels. */
export const PAGE_GAP = 16;
export const MIN_PDF_ZOOM = 0.25;
export const MAX_PDF_ZOOM = 4;

/** The zoom (1 = 100%) at which the widest page fills the viewport. */
export function fitWidthZoom(sizes: readonly PageSize[], viewportWidth: number): number {
  const widest = Math.max(0, ...sizes.map((s) => s.width));
  const available = viewportWidth - 2 * PAGE_GAP;
  if (!(widest > 0) || !(available > 0)) return 1;
  return available / (widest * CSS_PX_PER_PT);
}

export function layoutPages(sizes: readonly PageSize[], zoom: number): PagesLayout {
  let top = PAGE_GAP;
  let widest = 0;
  const pages = sizes.map((size) => {
    const box = { top, width: size.width * CSS_PX_PER_PT * zoom, height: size.height * CSS_PX_PER_PT * zoom };
    top += box.height + PAGE_GAP;
    widest = Math.max(widest, box.width);
    return box;
  });
  return { pages, width: widest + 2 * PAGE_GAP, height: pages.length ? top : 0 };
}

/** Indices of the pages in view plus `overscan` neighbors on each side; only these are rendered. */
export function visiblePageRange(
  layout: PagesLayout,
  scrollTop: number,
  viewportHeight: number,
  overscan = 1,
): { first: number; last: number } | null {
  const bottom = scrollTop + viewportHeight;
  let first = -1;
  let last = -1;
  layout.pages.forEach((page, i) => {
    if (page.top + page.height < scrollTop || page.top > bottom) return;
    if (first < 0) first = i;
    last = i;
  });
  if (first < 0) return null;
  return { first: Math.max(0, first - overscan), last: Math.min(layout.pages.length - 1, last + overscan) };
}

/** 1-based number of the page that takes most of the view; the last one once scrolled to the end. */
export function currentPage(layout: PagesLayout, scrollTop: number, viewportHeight: number): number {
  if (layout.pages.length === 0) return 0;
  if (scrollTop > 0 && scrollTop + viewportHeight >= layout.height - 1) return layout.pages.length;
  let best = 0;
  let bestSize = -Infinity;
  layout.pages.forEach((page, i) => {
    const size = Math.min(scrollTop + viewportHeight, page.top + page.height) - Math.max(scrollTop, page.top);
    // Half a pixel of tolerance: equal pages keep the upper one despite rounding
    if (size > bestSize + 0.5) {
      best = i;
      bestSize = size;
    }
  });
  return best + 1;
}

/**
 * The scroll position that keeps the document point shown `anchorY` pixels below the top of the view in place
 * when the zoom changes. Gaps do not scale, so the point is followed within its page.
 */
export function scrollAfterZoom(before: PagesLayout, after: PagesLayout, scrollTop: number, anchorY: number): number {
  const y = scrollTop + anchorY;
  let index = before.pages.findIndex((p) => y < p.top + p.height);
  if (index < 0) index = before.pages.length - 1;
  const from = before.pages[index];
  const to = after.pages[index];
  if (!from || !to || !(from.height > 0)) return scrollTop;
  const fraction = (y - from.top) / from.height;
  return to.top + fraction * to.height - anchorY;
}

export function clampScroll(position: number, contentSize: number, viewportSize: number): number {
  return Math.min(Math.max(0, position), Math.max(0, contentSize - viewportSize));
}
