import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Download, Loader2, Plus, X } from 'lucide-react';
import { usePdfPreview } from '../hooks/usePdfPreview';
import { createCustomPage } from '../lib/customPages';
import { getCablingEntries } from '../lib/cabling/print';
import { trapTabKey } from '../lib/domFocus';
import type { DomainId } from '../lib/domains';
import { saveBlob } from '../lib/exportPng';
import { onFlush } from '../lib/flush';
import { randomId } from '../lib/id';
import { getContentRows, getInitialSelection, summarizeContent, type ContentSelection } from '../lib/pdfContent';
import { pdfFileName, validatePdfOptions } from '../services/pdfLayout';
import { loadPdfSettings, savePdfSettings, type PdfSettings } from '../services/pdfSettings';
import { useUnits } from '../store/appSettingsStore';
import { useCabling } from '../store/useCabling';
import { useCanvases } from '../store/useCanvases';
import { getPdfNameTemplate } from '../store/exportNaming';
import { countOutputPages } from '../services/pdfPages/outputs';
import { useOutputs } from '../store/useOutputs';
import { usePages } from '../store/usePages';
import { usePatterns } from '../store/usePatterns';
import { setPlace, usePlace } from '../store/placeStore';
import { useProject } from '../store/useProject';
import { useSurfaces } from '../store/useSurfaces';
import { MAX_CUSTOM_PAGES, PAGE_LIMIT_MESSAGE } from '../types/customPage';
import type { PdfExportOptions, PdfLayoutMode } from '../types/pdf';
import PdfContentList from './PdfContentList';
import PdfPreview from './PdfPreview';
import { PAPER_CHOICES } from './pdf/paperChoices';
import PdfCoverSection from './pdf/PdfCoverSection';
import PdfDeliverySection from './pdf/PdfDeliverySection';
import PdfPageEditor from './pdf/PdfPageEditor';
import PdfPagesUndo, { type DialogDeletion } from './pdf/PdfPagesUndo';
import PdfSection from './pdf/PdfSection';
import PdfTitleBlockSection from './pdf/PdfTitleBlockSection';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';
import { labelClass } from './ui/styles';

type LayoutChoice = 'single' | 'multi-2' | 'multi-3' | 'multi-4';

const LAYOUT_CHOICES: ReadonlyArray<Segment<LayoutChoice>> = [
  { value: 'single', label: '1', tooltip: '1 screen per page', ariaLabel: '1 screen per page' },
  { value: 'multi-2', label: '2', tooltip: '2 screens per page', ariaLabel: '2 screens per page' },
  { value: 'multi-3', label: '3', tooltip: '3 screens per page', ariaLabel: '3 screens per page' },
  { value: 'multi-4', label: '4', tooltip: '4 screens per page', ariaLabel: '4 screens per page' },
];

const SAVE_DELAY_MS = 400;
const NOTICE_MS = 6000;

/** The left column; the right padding plus the scrollbar gutter equal the left padding. */
const COLUMN_CLASS =
  'scroll-stable col-start-1 row-start-1 flex min-h-0 flex-col gap-6 py-5 pr-[calc(1.25rem-var(--scrollbar-w))] pl-5';

function getLayoutChoice(s: Pick<PdfSettings, 'layoutMode' | 'screensPerPage'>): LayoutChoice {
  if (s.layoutMode === 'single_per_page') return 'single';
  return `multi-${s.screensPerPage}` as LayoutChoice;
}

function applyLayoutChoice(choice: LayoutChoice): { layoutMode: PdfLayoutMode; screensPerPage?: number } {
  if (choice === 'single') return { layoutMode: 'single_per_page' };
  return { layoutMode: 'multi_per_page', screensPerPage: Number(choice.slice(6)) };
}

const withPage = (selection: ContentSelection, id: string): ContentSelection =>
  selection.pages.includes(id) ? selection : { ...selection, pages: [...selection.pages, id] };

export default function PdfExportModal({ domain, onClose }: { domain: DomainId; onClose: () => void }) {
  const { patterns } = usePatterns();
  const { canvases } = useCanvases();
  const { surfaces } = useSurfaces();
  const { maps } = useOutputs();
  const { cabling } = useCabling();
  const { cover, customPages, picturesLoading, dispatch } = usePages();
  const { projectName, autosaveWarning } = useProject();
  const units = useUnits();

  const [settings, setSettings] = useState<PdfSettings>(() => {
    const loaded = loadPdfSettings(projectName);
    // The project name of the open project is the default PDF project name
    return { ...loaded, metadata: { ...loaded.metadata, projectName: projectName || loaded.metadata.projectName } };
  });
  const mapEntries = useMemo(
    () =>
      maps.map((m) => ({ id: m.id, name: m.name, outputs: m.outputs.length, pages: countOutputPages(m, patterns) })),
    [maps, patterns],
  );
  const cablingEntries = useMemo(() => getCablingEntries(patterns, cabling), [patterns, cabling]);
  const contentRows = useMemo(
    () => getContentRows(patterns, canvases, surfaces, customPages, units, picturesLoading, mapEntries, cablingEntries),
    [patterns, canvases, surfaces, customPages, units, picturesLoading, mapEntries, cablingEntries],
  );
  // A limit that was just hit, told in the footer
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  const showNotice = useCallback((text: string) => setNotice({ text }), []);
  const [selection, setSelection] = useState(() => getInitialSelection(contentRows, domain));
  const contentSummary = summarizeContent(contentRows, selection);
  const [downloading, setDownloading] = useState(false);
  const downloadingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const meta = settings.metadata;
  const options: PdfExportOptions = useMemo(
    () => ({
      layoutMode: settings.layoutMode,
      screensPerPage: settings.screensPerPage,
      selectedScreenIds: selection.screens,
      selectedCanvasIds: selection.canvases,
      selectedCablingIds: selection.cabling,
      selectedOutputMapIds: selection.outputs,
      selectedSurfaceIds: selection.surfaces,
      selectedPageIds: selection.pages,
      includeCover: cover.enabled,
      coverKind: cover.kind,
      coverPictures: cover.pictures,
      picturesLoading,
      includeDeliverySpec: settings.includeDeliverySpec,
      paperSize: settings.paperSize,
      deliverySpec: settings.deliverySpec,
      linkText: settings.linkText,
      linkUrl: settings.linkUrl,
      metadata: settings.metadata,
      units,
    }),
    [settings, selection, cover, picturesLoading, units],
  );
  const problems = validatePdfOptions(options, patterns, canvases, surfaces, customPages, maps, cabling);

  // Remember the settings between exports (debounced, the logo can be large); closing saves at once
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
    const timer = setTimeout(() => savePdfSettings(settings), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);
  const saveNow = useCallback(() => void savePdfSettings(settingsRef.current), []);
  useEffect(() => saveNow, [saveNow]);
  useEffect(() => onFlush(saveNow), [saveNow]);

  const preview = usePdfPreview({ options, patterns, canvases, surfaces, customPages, outputMaps: maps, cabling });
  const buildFailed = preview.error !== null && !preview.building;

  const update = (patch: Partial<PdfSettings>) => setSettings((s) => ({ ...s, ...patch }));
  const setMeta = (patch: Partial<PdfSettings['metadata']>) =>
    setSettings((s) => ({ ...s, metadata: { ...s.metadata, ...patch } }));

  // The custom page whose editor has taken the place of the left column; an undo can open it too
  const editingId = usePlace().pageId;
  const setEditingId = (pageId: string | null) => setPlace({ pageId });
  const editing = customPages.find((p) => p.id === editingId);
  const mainRef = useRef<HTMLDivElement | null>(null);
  const mainScroll = useRef(0);

  const openEditor = (id: string) => {
    mainScroll.current = mainRef.current?.scrollTop ?? 0;
    setEditingId(id);
  };
  /** The row of a page in the list; without one, the button that adds a page. */
  const focusPage = useCallback((pageId: string | null) => {
    const main = mainRef.current;
    const row = pageId === null ? null : main?.querySelector(`[data-page-row="${CSS.escape(pageId)}"]`);
    // The checkbox of a page without a picture is disabled: its menu takes the focus then
    const target = row?.querySelector<HTMLElement>('input:not(:disabled), button') ?? main?.querySelector<HTMLElement>('[data-add-page]');
    target?.focus();
  }, []);
  const closeEditor = () => {
    const id = editingId;
    flushSync(() => setEditingId(null));
    focusPage(id);
  };
  // A hidden column forgets how far it was scrolled
  useLayoutEffect(() => {
    if (!editing && mainRef.current) mainRef.current.scrollTop = mainScroll.current;
  }, [editing]);

  /** What the focus goes to after an undo, or in place of a lost one. */
  const focusRestored = (deletion: DialogDeletion | null) => {
    if (deletion?.kind === 'picture') {
      const { holder, index } = deletion;
      const list = `ul[aria-label="Pictures of the ${holder === null ? 'cover' : 'page'}"]`;
      const slot = `${list} [data-slot="add-${index}"]`;
      if (holder === null || holder === editingId) {
        dialogRef.current?.querySelector<HTMLElement>(slot)?.focus();
        return;
      }
    }
    if (editing) {
      dialogRef.current?.querySelector<HTMLElement>('[data-back]')?.focus();
      return;
    }
    focusPage(deletion?.kind === 'pages' ? (deletion.pages[0]?.id ?? null) : null);
  };

  const hasRoom = () => {
    if (customPages.length < MAX_CUSTOM_PAGES) return true;
    showNotice(PAGE_LIMIT_MESSAGE);
    return false;
  };
  const addPage = () => {
    if (!hasRoom()) return;
    const page = createCustomPage(randomId());
    dispatch({ type: 'pages/add', page });
    setSelection((s) => withPage(s, page.id));
    openEditor(page.id);
  };
  const pageActions = {
    onEdit: openEditor,
    onDuplicate: (sourceId: string) => {
      if (!hasRoom()) return;
      const id = randomId();
      flushSync(() => {
        dispatch({ type: 'pages/duplicate', sourceId, id });
        setSelection((s) => withPage(s, id));
      });
      focusPage(id);
    },
    onDelete: (id: string) => {
      const index = customPages.findIndex((p) => p.id === id);
      const neighbor = customPages[index + 1] ?? customPages[index - 1];
      flushSync(() => dispatch({ type: 'pages/remove', id }));
      focusPage(neighbor?.id ?? null);
    },
  };

  // Saves the file the preview shows; while it is being rebuilt, the download waits for it
  const download = async () => {
    if (downloadingRef.current) return;
    downloadingRef.current = true;
    setDownloading(true);
    const file = await preview.getCurrentFile();
    // A required field may have been cleared while waiting
    if (file && file.problems.length === 0) {
      try {
        await saveBlob(file.blob, file.fileName);
      } catch (err) {
        showNotice(`The PDF was not saved. ${err instanceof Error ? err.message : ''}`.trim());
      }
    }
    downloadingRef.current = false;
    setDownloading(false);
  };

  // Give the focus back to the element that opened the dialog (declared first: it reads the focus before the dialog takes it)
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  // The focus starts in the dialog
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  // A download that waits for a build which then fails: the focused button gets disabled, and the browser would
  // drop the focus to the body
  const downloadDisabled = problems.length > 0 || buildFailed;
  useEffect(() => {
    const active = document.activeElement;
    if (downloadDisabled && (active === document.body || active?.matches(':disabled'))) dialogRef.current?.focus();
  }, [downloadDisabled]);

  // The key listener reads the handler through a ref: it stays the same for the life of the dialog, so a re-render
  // in the middle of a key press (onClose is a new function each time) does not replace it
  const escapeRef = useRef(onClose);
  useEffect(() => {
    // In the editor Escape goes back to the list first
    escapeRef.current = editing ? closeEditor : onClose;
  });

  // Esc closes the dialog, Tab stays inside it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A popover or tooltip inside the dialog handles its own Escape first
      if (e.key === 'Escape' && !e.defaultPrevented) {
        escapeRef.current();
        return;
      }
      if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pageStart = editing ? preview.pageStarts?.[editing.id] : undefined;
  const focusedPage = useMemo(
    () => (editingId !== null && pageStart !== undefined ? { id: editingId, index: pageStart } : null),
    [editingId, pageStart],
  );

  return (
    <div className="app-modal-layer fixed inset-0 z-50 flex bg-black/60 px-6 pb-6 select-none">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-title"
        // Undo and redo work in here, for what was made in here (see store/editStore.ts)
        data-pdf-dialog=""
        className="app-no-drag flex min-h-0 w-full flex-col rounded-panel border border-popover bg-panel shadow-popover outline-none"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="pdf-title" className="text-title font-semibold text-fg">
            Export to PDF
          </h2>
          <IconButton label="Close" icon={<X size={16} aria-hidden />} onClick={onClose} />
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[400px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
          {/* Stays mounted behind the editor, so it keeps what is open in it */}
          <div ref={mainRef} className={`${COLUMN_CLASS} ${editing ? 'hidden!' : ''}`}>
            <PdfSection
              title="Content"
              actions={
                <>
                  <span className="mr-1 text-caption text-fg-muted tabular">
                    {contentSummary.selected} of {contentSummary.total} selected
                  </span>
                  <Button data-add-page size="sm" icon={<Plus size={16} aria-hidden />} onClick={addPage}>
                    Add page
                  </Button>
                </>
              }
            >
              <PdfContentList
                rows={contentRows}
                selection={selection}
                onChange={setSelection}
                domain={domain}
                pageActions={pageActions}
              />
            </PdfSection>

            <PdfSection title="Page layout">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span id="pdf-layout-label" className={labelClass}>
                    Screens per page
                  </span>
                  <SegmentedControl
                    fullWidth
                    aria-labelledby="pdf-layout-label"
                    options={LAYOUT_CHOICES}
                    value={getLayoutChoice(settings)}
                    onChange={(choice) => update(applyLayoutChoice(choice))}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-1.5">
                  <span id="pdf-paper-label" className={labelClass}>
                    Paper size (landscape)
                  </span>
                  <SegmentedControl
                    fullWidth
                    aria-labelledby="pdf-paper-label"
                    options={PAPER_CHOICES}
                    value={settings.paperSize}
                    onChange={(paperSize) => update({ paperSize })}
                  />
                </div>
              </div>
            </PdfSection>

            <PdfCoverSection revision={options} />

            <PdfTitleBlockSection meta={meta} onChange={setMeta} revision={options} />

            <PdfDeliverySection settings={settings} onChange={update} />
          </div>

          {editing && (
            <PdfPageEditor
              key={editing.id}
              page={editing}
              project={{ patterns, canvases, surfaces }}
              onBack={closeEditor}
              onFirstPicture={() => setSelection((s) => withPage(s, editing.id))}
              hiddenBlocks={preview.hiddenBlocks}
              className={COLUMN_CLASS}
            />
          )}

          <div className="relative col-start-2 row-start-1 grid min-h-0 min-w-0">
            <PdfPreview
              file={preview.file}
              building={preview.building}
              error={preview.error}
              empty={preview.empty}
              focusPage={focusedPage}
            />
            <PdfPagesUndo onFocus={focusRestored} />
          </div>
        </div>

        {/* Fixed height: two lines of messages fit, so nothing moves when they change */}
        <footer className="flex h-16 shrink-0 items-center gap-3 border-t border-line px-5">
          <div className="min-w-0 flex-1 text-caption" role="status">
            {notice ? (
              <p className="line-clamp-2 text-warning">{notice.text}</p>
            ) : problems.length > 0 ? (
              <>
                <p className={`text-warning ${autosaveWarning ? 'truncate' : 'line-clamp-2'}`}>{problems.join(' ')}</p>
                {/* Both matter: a missing field must not hide that the pictures are not being saved */}
                {autosaveWarning && (
                  <p className="truncate text-warning">
                    Autosave failed: {autosaveWarning.reason}. {autosaveWarning.hint}
                  </p>
                )}
              </>
            ) : buildFailed ? (
              <p className="line-clamp-2 text-danger">
                The PDF could not be built, see the message above the pages. Change a setting to try again.
              </p>
            ) : autosaveWarning ? (
              // The warning of the app is behind the dialog
              <p className="line-clamp-2 text-warning">
                Autosave failed: {autosaveWarning.reason}. {autosaveWarning.hint}
              </p>
            ) : (
              <p className="line-clamp-2 text-fg-muted">
                {downloading && preview.building
                  ? 'The download starts when the preview is updated...'
                  : pdfFileName(meta, getPdfNameTemplate())}
              </p>
            )}
          </div>
          {/* Not `loading`: that disables the button and drops the keyboard focus */}
          <Button
            variant="primary"
            icon={
              downloading ? (
                <Loader2 size={16} aria-hidden className="animate-spin" />
              ) : (
                <Download size={16} aria-hidden />
              )
            }
            onClick={() => void download()}
            disabled={downloadDisabled}
          >
            Download PDF
          </Button>
        </footer>
      </div>
    </div>
  );
}
