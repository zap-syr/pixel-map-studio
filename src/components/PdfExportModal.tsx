import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download, Eye, Plus, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { saveBlob } from '../lib/exportPng';
import { readImageAsDataUrl } from '../lib/imageFile';
import { createDefaultDeliverySpec, createDeliverySpecField } from '../services/deliverySpec';
import { generatePdf } from '../services/PdfGenerator';
import { pdfFileName, planPdfPages, validatePdfOptions } from '../services/pdfLayout';
import { loadPdfSettings, savePdfSettings, type PdfSettings } from '../services/pdfSettings';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import type { DeliverySpec, DeliverySpecField, PdfExportOptions, PdfLayoutMode } from '../types/pdf';
import TextField from './TextField';

type LayoutChoice = 'single' | 'multi-2' | 'multi-3' | 'multi-4';

const LAYOUT_CHOICES: ReadonlyArray<{ value: LayoutChoice; label: string }> = [
  { value: 'single', label: '1 screen per page' },
  { value: 'multi-2', label: '2 screens per page' },
  { value: 'multi-3', label: '3 screens per page' },
  { value: 'multi-4', label: '4 screens per page' },
];

const SAVE_DELAY_MS = 400;

const inputClass =
  'w-full rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm text-gray-100 outline-none focus:ring-2 focus:ring-sky-500';
const sectionTitle = 'text-xs font-semibold uppercase tracking-wider text-gray-400';
const smallButton =
  'flex items-center gap-1.5 rounded-md border border-gray-700 bg-gray-900 px-2.5 py-1.5 text-xs text-gray-100 hover:border-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-40';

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

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-gray-200">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-3.5 w-3.5 shrink-0 accent-sky-500"
      />
      <span className="min-w-0 truncate">{children}</span>
    </label>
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
        <span className="text-xs text-gray-400">{title}</span>
        <button type="button" onClick={() => onSetAll(!allSelected)} className="text-xs text-sky-300 hover:underline">
          {allSelected ? 'Select none' : 'Select all'}
        </button>
      </div>
      <ul className="flex max-h-32 flex-col gap-1.5 overflow-y-auto rounded-md border border-gray-800 bg-gray-900/60 p-2">
        {items.map((item) => (
          <li key={item.id}>
            <Check checked={selected.includes(item.id)} onChange={(on) => onToggle(item.id, on)}>
              {item.label}
            </Check>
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
      <div className="flex h-12 w-20 shrink-0 items-center justify-center overflow-hidden rounded border border-gray-700 bg-white">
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
      <button type="button" onClick={() => inputRef.current?.click()} className={smallButton}>
        <Upload size={13} aria-hidden />
        {value ? 'Replace' : 'Upload'} {label.toLowerCase()}
      </button>
      {value && (
        <button type="button" onClick={() => onChange(undefined)} className={smallButton}>
          <Trash2 size={13} aria-hidden />
          Remove
        </button>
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
    <div className="flex flex-col gap-3 rounded-md border border-gray-800 bg-gray-900/60 p-3">
      <p className="text-xs text-gray-500">
        Tick the lines that go onto the last page. Every value can be edited; a link is printed as a clickable URL.
      </p>
      <ul className="flex flex-col gap-2">
        {spec.fields.map((f, i) => (
          <li key={f.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-2">
            <input
              type="checkbox"
              checked={f.enabled}
              onChange={(e) => updateField(i, { enabled: e.target.checked })}
              aria-label={`Include ${f.label || 'field'} on the last page`}
              className="mt-2 h-3.5 w-3.5 accent-sky-500"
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
            <button
              type="button"
              onClick={() => removeField(i)}
              aria-label={`Remove ${f.label || 'field'}`}
              className="mt-1 rounded p-1.5 text-gray-400 hover:bg-red-500/20 hover:text-red-300 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <Trash2 size={14} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => addField('')} className={smallButton}>
          <Plus size={13} aria-hidden />
          Add field
        </button>
        <button type="button" onClick={() => addField('Codec')} className={smallButton}>
          <Plus size={13} aria-hidden />
          Add codec
        </button>
        <button type="button" onClick={() => onChange(createDefaultDeliverySpec())} className={smallButton}>
          <RotateCcw size={13} aria-hidden />
          Reset to defaults
        </button>
      </div>

      <Check checked={spec.namingEnabled} onChange={(namingEnabled) => onChange({ ...spec, namingEnabled })}>
        Naming structure and example
      </Check>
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

      <Check checked={spec.commentsEnabled} onChange={(commentsEnabled) => onChange({ ...spec, commentsEnabled })}>
        Comments
      </Check>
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

  // Esc closes the dialog, Tab stays inside it
  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select, textarea, a[href], iframe',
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
  }, [busy, onClose]);

  const disabled = busy !== null || problems.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-title"
        className="flex h-[92vh] w-full max-w-6xl flex-col rounded-lg border border-gray-700 bg-gray-950 shadow-2xl outline-none"
      >
        <header className="flex items-center justify-between border-b border-gray-800 px-5 py-3">
          <h2 id="pdf-title" className="text-base font-semibold text-gray-50">
            Export to PDF
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="Close"
            className="rounded p-1.5 text-gray-400 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-400 disabled:opacity-40"
          >
            <X size={18} aria-hidden />
          </button>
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
                <label className="flex flex-col gap-1 text-xs text-gray-400">
                  Screens layout
                  <select
                    value={getLayoutChoice(settings)}
                    onChange={(e) => setSettings((s) => ({ ...s, ...applyLayoutChoice(e.target.value as LayoutChoice) }))}
                    className={inputClass}
                  >
                    {LAYOUT_CHOICES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-400">
                  Paper size (landscape)
                  <select
                    value={settings.paperSize}
                    onChange={(e) => setSettings((s) => ({ ...s, paperSize: e.target.value === 'A3' ? 'A3' : 'A4' }))}
                    className={inputClass}
                  >
                    <option value="A4">A4</option>
                    <option value="A3">A3</option>
                  </select>
                </label>
              </div>
            </Section>

            <Section title="Title block">
              <TextField label="Project Name" value={meta.projectName} onChange={(projectName) => setMeta({ projectName })} />
              <TextField
                label="Venue (printed as Description)"
                value={meta.venue ?? ''}
                onChange={(venue) => setMeta({ venue })}
              />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Drawn By" value={meta.drawnBy} onChange={(drawnBy) => setMeta({ drawnBy })} />
                <TextField label="Version" value={meta.version} onChange={(version) => setMeta({ version })} />
                <TextField
                  label="Company Name"
                  value={meta.companyName ?? ''}
                  onChange={(companyName) => setMeta({ companyName })}
                />
                <label className="flex min-w-0 flex-col gap-1 text-xs text-gray-400">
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
              <p className="text-xs text-gray-500">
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
                <label className="flex w-40 flex-col gap-1 text-xs text-gray-400">
                  Inner margin (mm)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={settings.frameMarginMm}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, frameMarginMm: Math.min(100, Math.max(0, Number(e.target.value) || 0)) }))
                    }
                    onFocus={(e) => e.currentTarget.select()}
                    className={inputClass}
                  />
                </label>
              )}
            </Section>

            <Section title="Delivery specification">
              <Check
                checked={settings.includeDeliverySpec}
                onChange={(includeDeliverySpec) => {
                  setSettings((s) => ({ ...s, includeDeliverySpec }));
                  if (includeDeliverySpec) setSpecOpen(true);
                }}
              >
                Add the file delivery specification page (Delivery Spec)
              </Check>
              {settings.includeDeliverySpec && (
                <>
                  <button type="button" onClick={() => setSpecOpen((o) => !o)} className={`${smallButton} self-start`}>
                    {specOpen ? 'Hide' : 'Edit'} specification
                  </button>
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

          <div className="flex min-h-0 flex-col border-l border-gray-800 bg-gray-900/40">
            {previewUrl ? (
              <iframe src={previewUrl} title="PDF preview" className="min-h-0 flex-1 bg-white" />
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-gray-500">
                Press Preview PDF to see the document here.
              </div>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-gray-800 px-5 py-3">
          <div className="min-w-0 flex-1 text-xs">
            {error && (
              <p role="alert" className="text-red-300">
                {error}
              </p>
            )}
            {!error && problems.length > 0 && <p className="text-amber-300">{problems.join(' ')}</p>}
            {!error && problems.length === 0 && !busy && (
              <p className="text-gray-400">
                {pageCount} page(s) as {pdfFileName(meta)}
              </p>
            )}
            {busy && (
              <p role="status" className="text-sky-300">
                Rendering {busy.done} of {busy.total}...
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} disabled={busy !== null} className={smallButton}>
            Close
          </button>
          <button type="button" onClick={() => void run('preview')} disabled={disabled} className={smallButton}>
            <Eye size={14} aria-hidden />
            Preview PDF
          </button>
          <button
            type="button"
            onClick={() => void run('download')}
            disabled={disabled}
            className="flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-fg hover:bg-primary-hover active:bg-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download size={14} aria-hidden />
            Download PDF
          </button>
        </footer>
      </div>
    </div>
  );
}
