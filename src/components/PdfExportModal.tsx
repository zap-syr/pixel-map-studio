import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Eye, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { saveBlob } from '../lib/exportPng';
import { readImageAsDataUrl } from '../lib/imageFile';
import { createDefaultDeliverySpec, createDeliverySpecField } from '../services/deliverySpec';
import { generatePdf } from '../services/PdfGenerator';
import { getMissingMetadata, pdfFileName, planPdfPages, validatePdfOptions, type RequiredMetadata } from '../services/pdfLayout';
import { loadPdfSettings, savePdfSettings, type PdfSettings } from '../services/pdfSettings';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import type { DeliverySpec, DeliverySpecField, PdfExportOptions, PdfLayoutMode } from '../types/pdf';
import NumberField from './NumberField';
import TextField from './TextField';
import Button from './ui/Button';
import Checkbox from './ui/Checkbox';
import IconButton from './ui/IconButton';
import SegmentedControl, { type Segment } from './ui/SegmentedControl';
import { fieldClass, labelClass } from './ui/styles';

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
const sectionTitle = 'text-caption font-semibold uppercase tracking-wider text-fg-muted';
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
      <h3 className={sectionTitle}>{title}</h3>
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
}: {
  title: string;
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
          {allSelected ? 'Select none' : 'Select all'}
        </Button>
      </div>
      <ul className={`flex max-h-32 flex-col gap-1.5 overflow-y-auto p-2 ${boxClass}`}>
        {items.map((item) => (
          <li key={item.id}>
            <Checkbox checked={selected.includes(item.id)} onChange={(on) => onToggle(item.id, on)}>
              {item.label}
            </Checkbox>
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
  onError,
}: {
  label: string;
  value?: string;
  onChange: (dataUrl: string | undefined) => void;
  onError: (message: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="flex items-center gap-3">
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
          readImageAsDataUrl(file).then(onChange, (err: unknown) =>
            onError(err instanceof Error ? err.message : 'The image could not be loaded.'),
          );
        }}
      />
      <Button size="sm" icon={<Upload size={16} aria-hidden />} onClick={() => inputRef.current?.click()}>
        {value ? 'Replace' : 'Upload'} {label.toLowerCase()}
      </Button>
      {value && (
        <Button size="sm" icon={<Trash2 size={16} aria-hidden />} onClick={() => onChange(undefined)}>
          Remove
        </Button>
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
        className={inputClass}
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
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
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
  const pageCount = planPdfPages(options, patterns, canvases).length;

  // Remember the settings between exports (debounced, the logo can be large)
  useEffect(() => {
    const timer = setTimeout(() => savePdfSettings(settings), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings]);

  // Release the preview file when it is replaced or the dialog closes
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setMeta = (patch: Partial<PdfSettings['metadata']>) =>
    setSettings((s) => ({ ...s, metadata: { ...s.metadata, ...patch } }));

  const toggle = (ids: string[], id: string, on: boolean): string[] =>
    on ? [...ids.filter((x) => x !== id), id] : ids.filter((x) => x !== id);

  const run = useCallback(
    async (kind: 'preview' | 'download') => {
      setError(null);
      setBusy({ done: 0, total: 1 });
      try {
        const blob = await generatePdf({
          options,
          patterns,
          canvases,
          onProgress: (done, total) => setBusy({ done, total }),
        });
        if (kind === 'preview') setPreviewUrl(URL.createObjectURL(blob));
        else saveBlob(blob, pdfFileName(options.metadata));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'The PDF could not be created.');
      } finally {
        setBusy(null);
      }
    },
    [options, patterns, canvases],
  );

  // Give the focus back to the element that opened the dialog (declared first: it reads the focus before the dialog takes it)
  useEffect(() => {
    const opener = document.activeElement;
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  // The focus starts in the dialog and comes back to it when a render leaves it outside
  useEffect(() => {
    if (!dialogRef.current?.contains(document.activeElement)) dialogRef.current?.focus();
  }, [busy]);

  // The key listener reads these through a ref: it stays the same for the life of the dialog, so a re-render in
  // the middle of a key press (onClose is a new function each time) does not replace it
  const latest = useRef({ busy, onClose });
  useEffect(() => {
    latest.current = { busy, onClose };
  });

  // Esc closes the dialog, Tab stays inside it
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A popover or tooltip inside the dialog handles its own Escape first
      if (e.key === 'Escape' && !latest.current.busy && !e.defaultPrevented) {
        latest.current.onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), textarea, a[href], iframe',
        ),
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const disabled = busy !== null || problems.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-title"
        className="flex h-[92vh] w-full max-w-6xl flex-col rounded-panel border border-popover bg-panel shadow-popover outline-none"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 id="pdf-title" className="text-title font-semibold text-fg">
            Export to PDF
          </h2>
          <IconButton label="Close" icon={<X size={16} aria-hidden />} onClick={onClose} disabled={busy !== null} />
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,480px)_minmax(0,1fr)]">
          <div className="flex flex-col gap-6 overflow-y-auto p-5">
            <Section title="Content">
              <SelectionList
                title="Screens"
                items={patterns.map((p) => ({ id: p.id, label: p.screenName || 'Untitled' }))}
                selected={screenIds}
                onToggle={(id, on) => setScreenIds((ids) => toggle(ids, id, on))}
                onSetAll={(all) => setScreenIds(all ? patterns.map((p) => p.id) : [])}
              />
              <SelectionList
                title="Canvases (one page each)"
                items={canvases.map((c) => ({ id: c.id, label: `${c.name || 'Untitled'} (${c.items.length} screen(s))` }))}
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
                label="Project Name"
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
                  label="Drawn By"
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
                  label="Company Name"
                  value={meta.companyName ?? ''}
                  onChange={(companyName) => setMeta({ companyName })}
                />
                <label className={`flex min-w-0 flex-col gap-1 ${labelClass}`}>
                  Date
                  <input
                    type="date"
                    value={meta.date}
                    onChange={(e) => setMeta({ date: e.target.value })}
                    className={inputClass}
                  />
                </label>
              </div>
              <ImageUpload
                label="Logo"
                value={meta.companyLogoUrl}
                onChange={(companyLogoUrl) => setMeta({ companyLogoUrl })}
                onError={setError}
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
                onError={setError}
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
                Add the file delivery specification page (Delivery Spec)
              </Checkbox>
              {settings.includeDeliverySpec && (
                <>
                  <Button size="sm" className="self-start" onClick={() => setSpecOpen((o) => !o)}>
                    {specOpen ? 'Hide' : 'Edit'} specification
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

          <div className="flex min-h-0 flex-col rounded-br-panel border-l border-line bg-app">
            {previewUrl ? (
              <iframe src={previewUrl} title="PDF preview" className="min-h-0 flex-1 bg-white" />
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-body text-fg-subtle">
                Press Preview PDF to see the document here.
              </div>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <div className="min-w-0 flex-1 text-caption">
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            {!error && problems.length > 0 && <p className="text-warning">{problems.join(' ')}</p>}
            {!error && problems.length === 0 && !busy && (
              <p className="text-fg-muted">
                {pageCount} page(s) as {pdfFileName(meta)}
              </p>
            )}
            {busy && (
              <p role="status" className="text-accent">
                Rendering {busy.done} of {busy.total}...
              </p>
            )}
          </div>
          <Button onClick={onClose} disabled={busy !== null}>
            Close
          </Button>
          <Button icon={<Eye size={16} aria-hidden />} onClick={() => void run('preview')} disabled={disabled}>
            Preview PDF
          </Button>
          <Button
            variant="primary"
            icon={<Download size={16} aria-hidden />}
            onClick={() => void run('download')}
            disabled={disabled}
          >
            Download PDF
          </Button>
        </footer>
      </div>
    </div>
  );
}
