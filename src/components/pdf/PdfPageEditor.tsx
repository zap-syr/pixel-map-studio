import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, Plus, Trash2, Upload } from 'lucide-react';
import { loadPageFile } from '../../lib/coverPictures';
import { MAX_OWN_FIELDS, PAIR_LIMITS } from '../../lib/customPageFile';
import {
  applyBasedOn,
  basedOnValue,
  createPagePicture,
  emptyPair,
  formatPx,
  getBasedOnChoices,
  getBasedOnNote,
  getPanelCount,
  isHalfFilled,
  isNameless,
  parseBasedOnValue,
  roundToMm,
  SHEET_TITLES,
  withNewFile,
  type SourceProject,
} from '../../lib/customPages';
import { lengthCodec } from '../../lib/fieldCodecs';
import { MAX_NAME_LENGTH } from '../../lib/fileFields';
import { randomId } from '../../lib/id';
import { formatCount } from '../../lib/names';
import { hiddenKey } from '../../services/pdfPages/custom';
import { useUnits } from '../../store/appSettingsStore';
import { usePages } from '../../store/usePages';
import {
  MAX_PAGE_PICTURES,
  type CustomPage,
  type NumberPair,
  type OwnField,
  type PagePicture,
  type SheetTitleKind,
} from '../../types/customPage';
import NumberField from '../NumberField';
import SidebarSectionHeader from '../SidebarSectionHeader';
import TextField from '../TextField';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Select from '../ui/Select';
import { fieldClass, labelClass } from '../ui/styles';
import PdfSection from './PdfSection';
import PictureSlots, { type PictureSlotsHandle } from './PictureSlots';

const TITLE_CHOICES: ReadonlyArray<{ value: SheetTitleKind; label: string }> = [
  { value: 'pattern', label: SHEET_TITLES.pattern },
  { value: 'mask', label: SHEET_TITLES.mask },
  { value: 'own', label: 'Own text' },
];

const PAIRS = [
  { key: 'size', label: 'Size', unit: 'm' },
  { key: 'panelSize', label: 'Panel size', unit: 'mm' },
  { key: 'panelRes', label: 'Panel resolution', unit: 'px' },
] as const;

type PairKey = (typeof PAIRS)[number]['key'];

const PAIR_ROW = 'grid grid-cols-[96px_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2';

interface PdfPageEditorProps {
  page: CustomPage;
  project: SourceProject;
  onBack: () => void;
  /** The page got its first picture: from now on it can be exported. */
  onFirstPicture: () => void;
  className: string;
  /** Data blocks that did not fit on the printed sheet, by `hiddenKey`. */
  hiddenBlocks: Record<string, number> | undefined;
}

/** The settings of one custom page, in place of the left column of the dialog. */
export default function PdfPageEditor(props: PdfPageEditorProps) {
  const { page, project, onBack, onFirstPicture, className, hiddenBlocks } = props;
  const { picturesLoading, dispatch } = usePages();
  const units = useUnits();
  // Set once a new field would be out of view: room below "Own fields" keeps its header at the top
  const [fieldsRoom, setFieldsRoom] = useState<number>();
  const fieldsRef = useRef<HTMLElement | null>(null);
  const { pictures } = page;
  const [selectedId, setSelectedId] = useState(pictures[0]?.id);
  const picture = pictures.find((p) => p.id === selectedId) ?? pictures[0];
  const slotsRef = useRef<PictureSlotsHandle | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const addFieldRef = useRef<HTMLButtonElement | null>(null);
  const titleId = useId();
  const basedOnId = useId();

  // A new page starts at its picture, an existing one at the way back
  const startsEmpty = useRef(pictures.length === 0);
  useEffect(() => {
    rootRef.current
      ?.querySelector<HTMLButtonElement>(startsEmpty.current ? '[data-slot="add-0"]' : '[data-back]')
      ?.focus();
  }, []);

  const update = (patch: Partial<Omit<PagePicture, 'id' | 'dataUrl'>>) => {
    if (picture) dispatch({ type: 'pages/updatePicture', pageId: page.id, pictureId: picture.id, patch });
  };

  const setPair = (key: PairKey, half: keyof NumberPair, value: number | null) => {
    if (picture) update({ [key]: { ...picture[key], [half]: value } });
  };

  const fields = picture?.fields ?? [];
  const setField = (id: string, patch: Partial<OwnField>) =>
    update({ fields: fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const focusField = (index: number) => {
    const input = rootRef.current?.querySelectorAll<HTMLInputElement>('[data-field-name]')[index];
    if (input) input.focus();
    else addFieldRef.current?.focus();
  };
  const addField = () => {
    if (!picture || fields.length >= MAX_OWN_FIELDS) return;
    flushSync(() => update({ fields: [...fields, { id: randomId(), name: '', value: '' }] }));
    pinFields(fields.length);
    focusField(fields.length);
  };
  /** With the new row out of view, "Own fields" goes to the top of the column, so its button moves only once. */
  const pinFields = (index: number) => {
    const column = rootRef.current;
    const section = fieldsRef.current;
    const input = column?.querySelectorAll('[data-field-name]')[index];
    if (!column || !section || !input) return;
    const view = column.getBoundingClientRect();
    if (input.getBoundingClientRect().bottom <= view.bottom) return;
    const padding = parseFloat(getComputedStyle(column).paddingTop);
    flushSync(() => setFieldsRoom(column.clientHeight - 2 * padding));
    column.scrollTop += section.getBoundingClientRect().top - view.top - padding;
  };
  const removeField = (index: number) => {
    flushSync(() => update({ fields: fields.filter((_, i) => i !== index) }));
    focusField(Math.min(index, fields.length - 2));
  };

  const remove = (id: string) => {
    const index = pictures.findIndex((p) => p.id === id);
    const rest = pictures.filter((p) => p.id !== id);
    if (id === picture?.id) setSelectedId(rest[Math.min(index, rest.length - 1)]?.id);
    dispatch({ type: 'pages/removePicture', pageId: page.id, pictureId: id });
  };

  const note = getBasedOnNote(picture, project);
  const count = picture ? getPanelCount(picture) : null;
  const half = picture !== undefined && PAIRS.some(({ key }) => isHalfFilled(picture[key]));
  const loading = picturesLoading && picture !== undefined && !picture.dataUrl;
  const missing = !picturesLoading && picture !== undefined && !picture.dataUrl;
  const fileLine = missing ? `File missing: ${picture.fileName}` : loading ? 'Loading...' : picture?.fileName;

  const nameless = fields.some(isNameless);
  const hidden = (picture && hiddenBlocks?.[hiddenKey(page.id, picture.id)]) || 0;
  const fieldProblems = [
    ...(nameless ? ['A value without a name is not printed.'] : []),
    ...(hidden > 0 ? [`${formatCount(hidden, 'field')} ${hidden === 1 ? 'does' : 'do'} not fit on the sheet.`] : []),
  ].join(' ');

  const pairField = (key: PairKey, half: keyof NumberPair, label: string, unit: string): ReactNode => {
    const pair = picture?.[key] ?? emptyPair();
    const value = pair[half];
    const other = pair[half === 'w' ? 'h' : 'w'];
    const { min, max, integer } = PAIR_LIMITS[key];
    return (
      <NumberField
        // A new picture starts with a fresh field
        key={`${picture?.id ?? 'none'}-${key}-${half}`}
        labelHidden
        label={`${label} ${half === 'w' ? 'width' : 'height'}`}
        value={value ?? min}
        min={min}
        max={max}
        integer={integer}
        suffix={unit}
        // The pair of the size holds meters and reads in the units of the setting
        codec={key === 'size' ? lengthCodec(units) : undefined}
        disabled={!picture}
        // What is typed in feet is held to the millimeter, so that metric shows no conversion tail
        onChange={(next) => setPair(key, half, key === 'size' && units === 'imperial' ? roundToMm(next) : next)}
        optional={{
          empty: value === null,
          onClear: () => setPair(key, half, null),
          placeholder: value === null && other !== null ? 'Missing' : 'Not printed',
          warn: value === null && other !== null,
        }}
      />
    );
  };

  return (
    <div ref={rootRef} className={className}>
      <div className="flex items-center gap-2">
        <Button data-back variant="ghost" size="sm" icon={<ChevronLeft size={16} aria-hidden />} onClick={onBack}>
          Back
        </Button>
        <h2 className="text-title font-semibold text-fg">Custom page</h2>
      </div>

      <section className="flex flex-col gap-1.5">
        <label htmlFor={titleId} className={labelClass}>
          Sheet title
        </label>
        <div className="flex gap-2">
          <div className="flex w-40 shrink-0">
            <Select
              id={titleId}
              value={page.titleKind}
              options={TITLE_CHOICES}
              onChange={(titleKind) => dispatch({ type: 'pages/update', pageId: page.id, patch: { titleKind } })}
            />
          </div>
          <input
            type="text"
            aria-label="Own sheet title"
            placeholder="Own title"
            maxLength={MAX_NAME_LENGTH}
            value={page.ownTitle}
            disabled={page.titleKind !== 'own'}
            onChange={(e) =>
              dispatch({ type: 'pages/update', pageId: page.id, patch: { ownTitle: e.target.value } })
            }
            className={`h-control min-w-0 flex-1 ${fieldClass}`}
          />
        </div>
      </section>

      <PdfSection
        title="Pictures"
        actions={
          <span className="text-caption text-fg-muted tabular">
            {pictures.length} of {MAX_PAGE_PICTURES}
          </span>
        }
      >
        <PictureSlots
          ref={slotsRef}
          holder="page"
          max={MAX_PAGE_PICTURES}
          pictures={pictures}
          load={loadPageFile}
          onAdd={(files) => {
            const added = files.map(createPagePicture);
            setSelectedId(added[0]?.id);
            dispatch({ type: 'pages/addPictures', pageId: page.id, pictures: added });
            if (pictures.length === 0) onFirstPicture();
          }}
          onReplace={(id, file) => {
            const old = pictures.find((p) => p.id === id);
            if (!old) return;
            if (old.id === picture?.id) setSelectedId(file.id);
            const next = withNewFile(old, file);
            dispatch({ type: 'pages/replacePicture', pageId: page.id, pictureId: id, picture: next });
          }}
          onMove={(id, step) => dispatch({ type: 'pages/movePicture', pageId: page.id, pictureId: id, step })}
          onRemove={remove}
          onSelect={setSelectedId}
          selectedId={picture?.id}
          revision={page}
          checker
          loading={picturesLoading}
          hint={{ text: `PNG or JPEG, up to ${MAX_PAGE_PICTURES}. The pixel size is read from the file.`, warning: false }}
        />
      </PdfSection>

      <TextField
        label="Name"
        value={picture?.name ?? ''}
        maxLength={MAX_NAME_LENGTH}
        disabled={!picture}
        onChange={(name) => update({ name })}
      />

      <div className="flex flex-col gap-1.5">
        <span className={labelClass}>Resolution (read from the file)</span>
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-body font-medium text-fg tabular">
              {picture ? formatPx(picture.width, picture.height) : 'No picture yet'}
            </p>
            <p className={`h-4 truncate text-caption ${missing ? 'text-warning' : 'text-fg-subtle'}`}>
              {fileLine ?? 'PNG or JPEG'}
            </p>
          </div>
          <Button
            size="sm"
            icon={<Upload size={16} aria-hidden />}
            disabled={!picture}
            onClick={() => picture && slotsRef.current?.replace(pictures.indexOf(picture))}
          >
            Replace file
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={basedOnId} className={labelClass}>
          Based on
        </label>
        <Select
          id={basedOnId}
          value={basedOnValue(picture?.basedOn ?? null)}
          options={getBasedOnChoices(project, picture?.basedOn ?? null)}
          disabled={!picture}
          onChange={(value) => picture && update(applyBasedOn(picture, parseBasedOnValue(value), project))}
        />
        <p role="status" className={`h-4 truncate text-caption ${note.warning ? 'text-warning' : 'text-fg-subtle'}`}>
          {note.text}
        </p>
      </div>

      <PdfSection
        title="Screen data"
        actions={
          <span role="status" className={`text-caption ${half ? 'text-warning' : 'text-fg-subtle'}`}>
            {half ? 'Half filled pairs are not printed' : 'All optional, empty is not printed'}
          </span>
        }
      >
        {PAIRS.map(({ key, label, unit }) => (
          <div key={key} className={PAIR_ROW}>
            <span className={labelClass}>{label}</span>
            {pairField(key, 'w', label, unit)}
            <span aria-hidden className="text-caption text-fg-subtle">
              x
            </span>
            {pairField(key, 'h', label, unit)}
          </div>
        ))}
        <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-2">
          <span className={labelClass}>Panels</span>
          <p className={`truncate text-body tabular ${count && 'panels' in count ? 'text-fg' : 'text-fg-subtle'}`}>
            {count === null ? 'Needs a picture' : 'panels' in count ? count.panels : count.reason}
            {count && 'panels' in count && <span className="ml-2 text-caption text-fg-subtle">calculated</span>}
          </p>
        </div>
      </PdfSection>

      <section ref={fieldsRef} style={{ minHeight: fieldsRoom }} className="flex shrink-0 flex-col gap-2.5">
        {/* Stays at the top while a long list scrolls below it, so the button keeps its place */}
        {/* The strip above it covers the column's padding, where rows would otherwise show while scrolling */}
        <div className="sticky top-0 z-10 flex flex-col gap-1.5 bg-panel pb-1 before:absolute before:inset-x-0 before:-top-5 before:h-5 before:bg-panel">
          <SidebarSectionHeader
            title="Own fields"
            actions={
              <Button
                ref={addFieldRef}
                size="sm"
                icon={<Plus size={16} aria-hidden />}
                disabled={!picture || fields.length >= MAX_OWN_FIELDS}
                onClick={addField}
              >
                Add field
              </Button>
            }
          />
          {/* Two lines are reserved: a warning takes the place of the hint */}
          <p
            role="status"
            className={`h-8 overflow-hidden text-caption ${fieldProblems ? 'text-warning' : 'text-fg-subtle'}`}
          >
            {fieldProblems || 'A name and a value, printed with the data of the picture.'}
          </p>
        </div>
        {fields.length > 0 && (
          <ul className="flex flex-col gap-2">
            {fields.map((field, i) => (
              // The margin keeps a focused row clear of the sticky header
              <li key={field.id} className="flex items-center gap-2 *:scroll-mt-24 *:scroll-mb-4">
                <input
                  type="text"
                  data-field-name
                  aria-label={`Name of field ${i + 1}`}
                  placeholder="Name"
                  maxLength={MAX_NAME_LENGTH}
                  value={field.name}
                  onChange={(e) => setField(field.id, { name: e.target.value })}
                  className={`h-control min-w-0 flex-1 ${fieldClass} ${isNameless(field) ? 'border-warning!' : ''}`}
                />
                <input
                  type="text"
                  aria-label={`Value of field ${i + 1}`}
                  placeholder="Not printed"
                  maxLength={MAX_NAME_LENGTH}
                  value={field.value}
                  onChange={(e) => setField(field.id, { value: e.target.value })}
                  className={`h-control min-w-0 flex-1 ${fieldClass}`}
                />
                <IconButton
                  danger
                  label={`Remove field ${i + 1}`}
                  icon={<Trash2 size={16} aria-hidden />}
                  onClick={() => removeField(i)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
