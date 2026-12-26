import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Minus, Plus } from 'lucide-react';
import { CONTENT_REQUEST } from '../lib/pdfContent';
import { MAX_PDF_ZOOM, MIN_PDF_ZOOM } from '../lib/pdfView';
import { BUTTON_ZOOM_STEP } from '../lib/viewZoom';
import { getZoomShortcut } from '../lib/zoomShortcuts';
import { createPdfPagesView, type PagesViewState, type PdfPagesView } from '../services/pdfPagesView';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Menu, { type MenuEntry } from './ui/Menu';
import Tooltip from './ui/Tooltip';

interface PdfPreviewProps {
  /** The file to show; while null the pages already on screen stay. */
  file: Blob | null;
  building: boolean;
  error: string | null;
  /** Nothing is selected: a hint takes the place of the pages. */
  empty: boolean;
  /** A page to scroll to, once, as soon as the file that holds it is on screen; `id` tells the pages apart. */
  focusPage?: { id: string; index: number } | null;
}

const NO_PAGES: PagesViewState = { page: 0, pageCount: 0, zoom: 1, fit: true };

// aria-disabled instead of disabled: a disabled button drops the keyboard focus when the limit is reached
const LIMIT_CLASS =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-fg-disabled';

/** Toolbar and pages of the PDF preview. Every part of the toolbar has a fixed place and width. */
export default function PdfPreview({ file, building, error, empty, focusPage }: PdfPreviewProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<PdfPagesView | null>(null);
  const fileRef = useRef<Blob | null>(null);
  const [view, setView] = useState<PagesViewState>(NO_PAGES);
  const [painted, setPainted] = useState<Blob | null>(null);
  const [viewError, setViewError] = useState<string | null>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const pages = createPdfPagesView(scroller, content, {
      onState: setView,
      onPainted: () => {
        setPainted(fileRef.current);
        setViewError(null);
      },
      onError: (message) => {
        setPainted(fileRef.current);
        setViewError(message);
      },
    });
    viewRef.current = pages;
    return () => {
      pages.destroy();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => {
    fileRef.current = file;
    if (file) viewRef.current?.setDocument(file);
  }, [file]);

  useEffect(() => {
    if (empty) viewRef.current?.clear();
  }, [empty]);

  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    if (!focusPage) {
      scrolledTo.current = null;
      return;
    }
    if (building || painted !== file || scrolledTo.current === focusPage.id) return;
    scrolledTo.current = focusPage.id;
    viewRef.current?.showPage(focusPage.index);
  }, [focusPage, building, painted, file]);

  const updating = !empty && (building || (file !== null && painted !== file));
  const hasPages = view.pageCount > 0;
  const percent = Math.round(view.zoom * 100);
  const canZoomIn = hasPages && view.zoom < MAX_PDF_ZOOM;
  const canZoomOut = hasPages && view.zoom > MIN_PDF_ZOOM;
  const zoomIn = () => viewRef.current?.zoomBy(BUTTON_ZOOM_STEP);
  const zoomOut = () => viewRef.current?.zoomBy(1 / BUTTON_ZOOM_STEP);
  const zoomTo = (zoom: number | 'fit') => viewRef.current?.setZoom(zoom);
  const message = error ?? viewError;

  const levels: MenuEntry[] = [
    { type: 'item', id: '200', label: '200%', onSelect: () => zoomTo(2) },
    { type: 'item', id: '100', label: '100%', shortcut: 'Shift+0', onSelect: () => zoomTo(1) },
    { type: 'item', id: '50', label: '50%', onSelect: () => zoomTo(0.5) },
    { type: 'item', id: 'fit', label: 'Fit width', shortcut: 'Shift+1', onSelect: () => zoomTo('fit') },
  ];

  // The arrows, Page Up/Down, Home, End and Space scroll natively; only the zoom keys are added
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const shortcut = hasPages ? getZoomShortcut(e) : null;
    if (!shortcut) return;
    e.preventDefault();
    if (shortcut === 'in') zoomIn();
    else if (shortcut === 'out') zoomOut();
    else zoomTo(shortcut === 'fit' ? 'fit' : 1);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-col rounded-br-panel border-l border-line bg-app">
      <div
        role="toolbar"
        aria-label="Preview"
        className="grid h-11 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-line bg-panel px-3"
      >
        <div className="flex min-w-0 items-center gap-4 overflow-hidden text-caption whitespace-nowrap">
          <span className="h-4 min-w-24 text-fg-muted tabular">
            {hasPages ? `Page ${view.page} of ${view.pageCount}` : ''}
          </span>
          {/* Always mounted: the place is reserved and the change is announced */}
          <span role="status" className="text-accent">
            {/* Without pages the message in their place says enough */}
            {updating && hasPages ? 'Updating...' : ''}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          <IconButton
            label="Zoom out"
            shortcut="-"
            icon={<Minus size={16} aria-hidden />}
            aria-disabled={!canZoomOut}
            className={LIMIT_CLASS}
            onClick={canZoomOut ? zoomOut : undefined}
          />
          <Menu
            label="Zoom level"
            align="center"
            items={levels}
            renderTrigger={(props) => (
              <Tooltip content="Zoom level">
                <button
                  {...props}
                  type="button"
                  aria-label={`Zoom level ${percent}%`}
                  disabled={!hasPages}
                  className="h-control-sm w-12 cursor-pointer rounded-control-sm text-center text-caption font-medium text-fg tabular hover:bg-hover aria-expanded:bg-hover disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent"
                >
                  {percent}%
                </button>
              </Tooltip>
            )}
          />
          <IconButton
            label="Zoom in"
            shortcut="+"
            icon={<Plus size={16} aria-hidden />}
            aria-disabled={!canZoomIn}
            className={LIMIT_CLASS}
            onClick={canZoomIn ? zoomIn : undefined}
          />
        </div>
        <Tooltip content="Fit the page width" shortcut="Shift+1" className="justify-self-end">
          <Button
            variant="ghost"
            size="sm"
            disabled={!hasPages}
            aria-pressed={hasPages && view.fit}
            className="aria-pressed:bg-selected aria-pressed:text-fg"
            onClick={() => zoomTo('fit')}
          >
            Fit width
          </Button>
        </Tooltip>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollerRef}
          tabIndex={0}
          role="region"
          aria-label="PDF pages"
          onKeyDown={onKeyDown}
          className="scroll-stable absolute inset-0 overflow-auto [scrollbar-gutter:stable_both-edges] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent [&::-webkit-scrollbar]:h-(--scrollbar-w)"
        >
          {/* The pages inside belong to the pdf.js view, not to React */}
          <div ref={contentRef} className="relative min-w-full" />
        </div>
        {(empty || (!hasPages && !message)) && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-app p-6 text-center text-body text-fg-subtle">
            {empty ? `${CONTENT_REQUEST} to see the document.` : 'Building the preview...'}
          </div>
        )}
        {message && !empty && (
          <p
            role="alert"
            className="absolute inset-x-4 top-3 rounded-control border border-danger bg-raised px-3 py-2 text-caption text-danger shadow-popover"
          >
            {message}
            {hasPages && <span className="block text-fg-muted">The preview shows the last version that could be built.</span>}
          </p>
        )}
      </div>
    </div>
  );
}
