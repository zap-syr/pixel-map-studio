import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Loader2, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { usePdfPreview } from '../hooks/usePdfPreview';
import { formatScreenCount } from '../lib/canvasLibrary';
import { trapTabKey } from '../lib/domFocus';
import { saveBlob } from '../lib/exportPng';
import { readImageAsDataUrl } from '../lib/imageFile';
import { createDefaultDeliverySpec, createDeliverySpecField } from '../services/deliverySpec';
import { getMissingMetadata, pdfFileName, validatePdfOptions, type RequiredMetadata } from '../services/pdfLayout';
import { loadPdfSettings, savePdfSettings, type PdfSettings } from '../services/pdfSettings';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import type { DeliverySpec, DeliverySpecField, PdfExportOptions, PdfLayoutMode } from '../types/pdf';
import NumberField from './NumberField';
import PdfPreview from './PdfPreview';
import SidebarSectionHeader from './SidebarSectionHeader';
import TextField from './TextField';
import Button from './ui/Button';
import Checkbox from './ui/Checkbox';
import IconButton from './ui/IconButton';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';
import StableLabel from './ui/StableLabel';
import { fieldClass, labelClass } from './ui/styles';
import Tooltip from './ui/Tooltip';

type LayoutChoice = 'single' | 'multi-2' | 'multi-3' | 'multi-4';

const LAYOUT_CHOICES: ReadonlyArray<Segment<LayoutChoice>> = [
  { value: 'single', label: '1', tooltip: '1 screen per page', ariaLabel: '1 screen per page' },
  { value: 'multi-2', label: '2', tooltip: '2 screens per page', ariaLabel: '2 screens per page' },
  { value: 'multi-3', label: '3', tooltip: '3 screens per page', ariaLabel: '3 screens per page' },
  { value: 'multi-4', label: '4', tooltip: '4 screens per page', ariaLabel: '4 screens per page' },
];

const PAPER_CHOICES: ReadonlyArray<Segment<PdfSettings['paperSize']>> = [
  { value: 'A4', label: 'A4' },
  { value: 'A3', label: 'A3' },
];

const SAVE_DELAY_MS = 400;

const inputClass = `min-h-control py-1 ${fieldClass}`;
/** Grouped block (selection lists, delivery spec editor): field surface inside the dialog panel. */
const boxClass = 'rounded-control border border-line bg-field';

function getLayoutChoice(s: Pick<PdfSettings, 'layoutMode' | 'screensPerPage'>): LayoutChoice {
  if (s.layoutMode === 'single_per_page') return 'single';
  return `multi-${s.screensPerPage}` as LayoutChoice;
}

function applyLayoutChoice(choice: LayoutChoice): { layoutMode: PdfLayoutMode; screensPerPage?: number } {
  if (choice === 'single') return { layoutMode: 'single_per_page' };
  return { layoutMode: 'multi_per_page', screensPerPage: Number(choice.slice(6)) };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <SidebarSectionHeader title={title} />
      {children}
    </section>
  );
}

/** A titled list of checkboxes with a Select all / Select none switch. */
function SelectionList({
  title,
  items,
  selected,
  onToggle,
  onSetAll,
  heightClass,
}: {
  title: string;
  /** Maximum height of the list; longer lists scroll inside. */
  heightClass: string;
  items: ReadonlyArray<{ id: string; label: string }>;
  selected: readonly string[];
  onToggle: (id: string, on: boolean) => void;
  onSetAll: (all: boolean) => void;
}) {
  const allSelected = items.length > 0 && items.every((i) => selected.includes(i.id));
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <span className={labelClass}>{title}</span>
        <Button variant="ghost" size="sm" onClick={() => onSetAll(!allSelected)}>
          <StableLabel label={allSelected ? 'Select none' : 'Select all'} options={['Select none', 'Select all']} />
        </Button>
      </div>
      <ul className={`scroll-stable flex flex-col gap-1.5 p-2 ${heightClass} ${boxClass}`}>
        {items.map((item) => (
          // flex: in a line box the row height would follow the baseline, which differs with the tick
          <li key={item.id} className="flex min-w-0">
            <Tooltip content={item.label} onlyWhenTruncated className="max-w-full min-w-0">
              <Checkbox checked={selected.includes(item.id)} onChange={(on) => onToggle(item.id, on)}>
                {item.label}
              </Checkbox>
            </Tooltip>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** File picker for the logo and the frame: PNG/JPEG only, shows a preview and a remove button. */
function ImageUpload({
  label,
  value,
  onChange,
  revision,
}: {
  label: string;
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
  /** Changes with every change of the export settings; the message of a failed upload then disappears. */
  revision: unknown;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  // A new object per attempt: the same message twice in a row is still a new error
  const [error, setError] = useState<{ message: string } | null>(null);
  const [seen, setSeen] = useState(revision);
  if (seen !== revision) {
    setSeen(revision);
    setError(null);
  }
  // Once per message: the user may scroll away while it is shown
  const alertRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (error !== null) alertRef.current?.scrollIntoView({ block: 'nearest' });
  }, [error]);
  const noun = label.toLowerCase();
  return (
    <div className="relative flex items-center gap-3">
      <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded-control-sm border border-field-line bg-white">
        {value ? (
          <img src={value} alt={`${label} preview`} className="max-h-full max-w-full object-contain" />
        ) : (
          <span className="text-caption text-fg-subtle">none</span>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          readImageAsDataUrl(file).then(
            (url) => {
              setError(null);
              onChange(url);
            },
            (err: unknown) =>
              setError({ message: err instanceof Error ? err.message : 'The image could not be loaded.' }),
          );
        }}
      />
      <Button size="sm" icon={<Upload size={16} aria-hidden />} onClick={() => inputRef.current?.click()}>
        <StableLabel label={`${value ? 'Replace' : 'Upload'} ${noun}`} options={[`Replace ${noun}`, `Upload ${noun}`]} />
      </Button>
      {value && (
        <Button size="sm" icon={<Trash2 size={16} aria-hidden />} onClick={() => onChange(undefined)}>
          Remove
        </Button>
      )}
      {error && (
        // Floats over what follows, so nothing moves, and lets clicks through
        <p
          role="alert"
          ref={alertRef}
          className="pointer-events-none absolute inset-x-0 top-full z-10 mt-1 rounded-control-sm border border-danger/40 bg-(--danger-bg) px-2 py-1 text-caption text-danger shadow-popover"
        >
          {error.message}
        </p>
      )}
    </div>
  );
}

function DeliverySpecEditor({ spec, onChange }: { spec: DeliverySpec; onChange: (spec: DeliverySpec) => void }) {
  const updateField = (index: number, patch: Partial<DeliverySpecField>) =>
    onChange({ ...spec, fields: spec.fields.map((f, i) => (i === index ? { ...f, ...patch } : f)) });
  const removeField = (index: number) => onChange({ ...spec, fields: spec.fields.filter((_, i) => i !== index) });
  const addField = (label: string) =>
    onChange({ ...spec, fields: [...spec.fields, createDeliverySpecField(label, crypto.randomUUID())] });

  return (
    <div className={`flex flex-col gap-3 p-3 ${boxClass}`}>
      <p className="text-caption text-fg-subtle">
        Tick the lines that go onto the last page. Every value can be edited; a link is printed as a clickable URL.
      </p>
      <ul className="flex flex-col gap-2">
        {spec.fields.map((f, i) => (
          <li key={f.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-2">
            <Checkbox
              checked={f.enabled}
              onChange={(enabled) => updateField(i, { enabled })}
              aria-label={`Include ${f.label || 'field'} on the last page`}
              className="mt-1"
            />
            <div className="grid min-w-0 grid-cols-2 gap-1.5">
              <input
                value={f.label}
                onChange={(e) => updateField(i, { label: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Field name"
                placeholder="Name"
                className={inputClass}
              />
              <input
                value={f.value}
                onChange={(e) => updateField(i, { value: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`${f.label || 'Field'} value`}
                placeholder="Value"
                className={inputClass}
              />
              <input
                value={f.url ?? ''}
                onChange={(e) => updateField(i, { url: e.target.value })}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={`${f.label || 'Field'} download link`}
                placeholder="Download link (optional)"
                className={`${inputClass} col-span-2`}
              />
            </div>
            <IconButton
              danger
              label={`Remove ${f.label || 'field'}`}
              icon={<Trash2 size={16} aria-hidden />}
              onClick={() => removeField(i)}
              className="mt-0.5"
            />
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => addField('')}>
          Add field
        </Button>
        <Button size="sm" icon={<Plus size={16} aria-hidden />} onClick={() => addField('Codec')}>
          Add codec
        </Button>
        <Button size="sm" icon={<RotateCcw size={16} aria-hidden />} onClick={() => onChange(createDefaultDeliverySpec())}>
          Reset to defaults
        </Button>
      </div>

      <Checkbox checked={spec.namingEnabled} onChange={(namingEnabled) => onChange({ ...spec, namingEnabled })}>
        Naming structure and example
      </Checkbox>
      <TextField
        label="Naming structure"
        value={spec.namingStructure}
        onChange={(namingStructure) => onChange({ ...spec, namingStructure })}
      />
      <TextField
        label="Example"
        value={spec.namingExample}
        onChange={(namingExample) => onChange({ ...spec, namingExample })}
      />

      <Checkbox checked={spec.commentsEnabled} onChange={(commentsEnabled) => onChange({ ...spec, commentsEnabled })}>
        Comments
      </Checkbox>
      <textarea
        value={spec.comments}
        onChange={(e) => onChange({ ...spec, comments: e.target.value })}
        aria-label="Comments"
        rows={5}
        className={`scroll-stable ${inputClass}`}
      />
    </div>
  );
}

export default function PdfExportModal({ onClose }: { onClose: () => void }) {
  const { patterns } = usePatterns();
  const { canvases } = useCanvases();
  const { projectName } = useProject();

  const [settings, setSettings] = useState<PdfSettings>(() => {
    const loaded = loadPdfSettings(projectName);
    // The project name of the open project is the default PDF project name
    return { ...loaded, metadata: { ...loaded.metadata, projectName: projectName || loaded.metadata.projectName } };
  });
  const [screenIds, setScreenIds] = useState<string[]>(() => patterns.map((p) => p.id));
  const [canvasIds, setCanvasIds] = useState<string[]>(() =>
    canvases.filter((c) => c.items.length > 0).map((c) => c.id),
  );
  const [downloading, setDownloading] = useState(false);
  const downloadingRef = useRef(false);
  const [specOpen, setSpecOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const meta = settings.metadata;
  const options: PdfExportOptions = useMemo(
    () => ({
      layoutMode: settings.layoutMode,
      screensPerPage: settings.screensPerPage,
      selectedScreenIds: screenIds,
      selectedCanvasIds: canvasIds,
      includeDeliverySpec: settings.includeDeliverySpec,
      paperSize: settings.paperSize,
      customFrameDataUrl: settings.customFrameDataUrl,
      frameMarginMm: settings.frameMarginMm,
      deliverySpec: settings.deliverySpec,
      metadata: settings.metadata,
    }),
    [settings, screenIds, canvasIds],
  );
  const problems = validatePdfOptions(options, patterns, canvases);
  // Short text under the field itself; the footer keeps the full sentences
  const missing = getMissingMetadata(meta);
  const requiredError = (field: RequiredMetadata) => (missing.includes(field) ? 'Required' : '');

  // Remember the settings between exports (debounced, the logo can be large); closing saves at once
  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
    const timer = setTimeout(() => savePdfSettings(settings), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);
  useEffect(() => () => savePdfSettings(settingsRef.current), []);

  const preview = usePdfPreview({ options, patterns, canvases });
  const buildFailed = preview.error !== null && !preview.building;

  const setMeta = (patch: Partial<PdfSettings['metadata']>) =>
    setSettings((s) => ({ ...s, metadata: { ...s.metadata, ...patch } }));

  const toggle = (ids: string[], id: string, on: boolean): string[] =>
    on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id);

  // Saves the file the preview shows; while it is being rebuilt, the download waits for it
  const download = async () => {
    if (downloadingRef.current) return;
    downloadingRef.current = true;
    setDownloading(true);
    const file = await preview.getCurrentFile();
    // A required field may have been cleared while waiting
    if (file && file.problems.length === 0) saveBlob(file.blob, file.fileName);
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

  // The key listener reads onClose through a ref: it stays the same for the life of the dialog, so a re-render in
  // the middle of a key press (onClose is a new function each time) does not replace it
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });

  // Esc closes the dialog, Tab stays inside it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A popover or tooltip inside the dialog handles its own Escape first
      if (e.key === 'Escape' && !e.defaultPrevented) {
        closeRef.current();
        return;
      }
      if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex bg-black/60 p-6">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-title"
        className="flex min-h-0 w-full flex-col rounded-panel border border-popover bg-panel shadow-popover outline-none"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="pdf-title" className="text-title font-semibold text-fg">
            Export to PDF
          </h2>
          <IconButton label="Close" icon={<X size={16} aria-hidden />} onClick={onClose} />
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[400px_minmax(0,1fr)] grid-rows-[minmax(0,1fr)]">
          {/* The right padding plus the scrollbar gutter equal the left padding */}
          <div className="scroll-stable flex flex-col gap-6 py-5 pr-[calc(1.25rem-var(--scrollbar-w))] pl-5">
            <Section title="Content">
              <SelectionList
                title="Screens"
                heightClass="max-h-64"
                items={patterns.map((p) => ({ id: p.id, label: p.screenName || 'Untitled' }))}
                selected={screenIds}
                onToggle={(id, on) => setScreenIds((ids) => toggle(ids, id, on))}
                onSetAll={(all) => setScreenIds(all ? patterns.map((p) => p.id) : [])}
              />
              <SelectionList
                title="Canvases (one page each)"
                heightClass="max-h-32"
                items={canvases.map((c) => ({ id: c.id, label: `${c.name || 'Untitled'} (${formatScreenCount(c.items.length)})` }))}
                selected={canvasIds}
                onToggle={(id, on) => setCanvasIds((ids) => toggle(ids, id, on))}
                onSetAll={(all) => setCanvasIds(all ? canvases.map((c) => c.id) : [])}
              />
            </Section>

            <Section title="Page layout">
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
                    onChange={(choice) => setSettings((s) => ({ ...s, ...applyLayoutChoice(choice) }))}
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
                    onChange={(paperSize) => setSettings((s) => ({ ...s, paperSize }))}
                  />
                </div>
              </div>
            </Section>

            <Section title="Title block">
              <TextField
                label="Project name"
                value={meta.projectName}
                onChange={(projectName) => setMeta({ projectName })}
                error={requiredError('projectName')}
              />
              <TextField
                label="Venue (printed as Description)"
                value={meta.venue ?? ''}
                onChange={(venue) => setMeta({ venue })}
              />
              <div className="grid grid-cols-2 gap-3">
                <TextField
                  label="Drawn by"
                  value={meta.drawnBy}
                  onChange={(drawnBy) => setMeta({ drawnBy })}
                  error={requiredError('drawnBy')}
                />
                <TextField
                  label="Version"
                  value={meta.version}
                  onChange={(version) => setMeta({ version })}
                  error={requiredError('version')}
                />
                <TextField
                  label="Company name"
                  value={meta.companyName ?? ''}
                  onChange={(companyName) => setMeta({ companyName })}
                />
                <label className={`flex min-w-0 flex-col gap-1.5 ${labelClass}`}>
                  Date
                  <input
                    type="date"
                    value={meta.date}
                    onChange={(e) => setMeta({ date: e.target.value })}
                    className={`h-control ${fieldClass}`}
                  />
                </label>
              </div>
              <ImageUpload
                label="Logo"
                value={meta.companyLogoUrl}
                onChange={(companyLogoUrl) => setMeta({ companyLogoUrl })}
                revision={options}
              />
            </Section>

            <Section title="Custom frame">
              <p className="text-caption text-fg-subtle">
                Optional full-page image drawn behind every page instead of the built-in border. The content stays
                inside the margin below.
              </p>
              <ImageUpload
                label="Frame"
                value={settings.customFrameDataUrl}
                onChange={(customFrameDataUrl) => setSettings((s) => ({ ...s, customFrameDataUrl }))}
                revision={options}
              />
              {settings.customFrameDataUrl && (
                <div className="w-40">
                  <NumberField
                    label="Inner margin (mm)"
                    min={0}
                    max={100}
                    integer={false}
                    value={settings.frameMarginMm}
                    onChange={(frameMarginMm) => setSettings((s) => ({ ...s, frameMarginMm }))}
                  />
                </div>
              )}
            </Section>

            <Section title="Delivery specification">
              <Checkbox
                checked={settings.includeDeliverySpec}
                onChange={(includeDeliverySpec) => {
                  setSettings((s) => ({ ...s, includeDeliverySpec }));
                  if (includeDeliverySpec) setSpecOpen(true);
                }}
              >
                Add delivery specification page
              </Checkbox>
              {settings.includeDeliverySpec && (
                <>
                  <Button size="sm" className="self-start" onClick={() => setSpecOpen((o) => !o)}>
                    <StableLabel
                      label={`${specOpen ? 'Hide' : 'Edit'} specification`}
                      options={['Hide specification', 'Edit specification']}
                    />
                  </Button>
                  {specOpen && (
                    <DeliverySpecEditor
                      spec={settings.deliverySpec}
                      onChange={(deliverySpec) => setSettings((s) => ({ ...s, deliverySpec }))}
                    />
                  )}
                </>
              )}
            </Section>
          </div>

          <PdfPreview
            file={preview.file}
            building={preview.building}
            error={preview.error}
            empty={preview.empty}
          />
        </div>

        {/* Fixed height: two lines of messages fit, so nothing moves when they change */}
        <footer className="flex h-16 shrink-0 items-center gap-3 border-t border-line px-5">
          <div className="min-w-0 flex-1 text-caption" role="status">
            {problems.length > 0 ? (
              <p className="line-clamp-2 text-warning">{problems.join(' ')}</p>
            ) : buildFailed ? (
              <p className="line-clamp-2 text-danger">
                The PDF could not be built, see the message above the pages. Change a setting to try again.
              </p>
            ) : (
              <p className="line-clamp-2 text-fg-muted">
                {downloading && preview.building
                  ? 'The download starts when the preview is updated...'
                  : pdfFileName(meta)}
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
