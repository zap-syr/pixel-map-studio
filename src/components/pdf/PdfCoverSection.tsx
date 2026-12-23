import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from 'lucide-react';
import {
  addPicture,
  coverPictureStore,
  loadCoverPicture,
  movePicture,
  removePicture,
  replacePicture,
} from '../../lib/coverPictures';
import { MAX_COVER_PICTURES, type CoverPicture, type PdfCoverKind } from '../../types/pdf';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import SegmentedControl from '../ui/SegmentedControl';
import PdfSection from './PdfSection';
import UploadErrorMessage from './UploadErrorMessage';
import { useUploadError } from './uploadError';

const SLOTS = Array.from({ length: MAX_COVER_PICTURES }, (_, i) => i);

// aria-disabled instead of disabled: the button a picture was moved or removed with keeps the focus
const LIMIT_CLASS =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-fg-disabled';

interface PdfCoverSectionProps {
  enabled: boolean;
  kind: PdfCoverKind;
  pictures: readonly CoverPicture[];
  onEnabledChange: (enabled: boolean) => void;
  onKindChange: (kind: PdfCoverKind) => void;
  revision: unknown;
}

/** The cover settings: every control keeps its place, what cannot be used is disabled. */
export default function PdfCoverSection({
  enabled,
  kind,
  pictures,
  onEnabledChange,
  onKindChange,
  revision,
}: PdfCoverSectionProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  /** The picture the open file dialog replaces; null adds pictures. */
  const replacing = useRef<string | null>(null);
  const [loadingSlot, setLoadingSlot] = useState<number | null>(null);
  const { message, alertRef, fail, clear } = useUploadError(revision);

  const pick = (slot: number) => {
    const input = inputRef.current;
    if (loadingSlot !== null || !input) return;
    replacing.current = pictures[slot]?.id ?? null;
    input.multiple = replacing.current === null;
    input.click();
  };

  const load = async (files: File[]) => {
    const target = replacing.current;
    const at = pictures.findIndex((p) => p.id === target);
    const taken = files.slice(0, at >= 0 ? 1 : MAX_COVER_PICTURES - pictures.length);
    setLoadingSlot(at >= 0 ? at : pictures.length);
    clear();
    const loaded: CoverPicture[] = [];
    let failure: unknown = null;
    for (const file of taken) {
      try {
        loaded.push(await loadCoverPicture(file));
      } catch (error) {
        failure ??= error;
      }
    }
    // Rendered at once: a change of the pictures clears the message, so it must come afterwards
    flushSync(() => {
      coverPictureStore.update((list) =>
        list.some((p) => p.id === target) && loaded[0]
          ? replacePicture(list, target!, loaded[0])
          : loaded.reduce(addPicture, [...list]),
      );
      setLoadingSlot(null);
    });
    const left = files.length - taken.length;
    if (left > 0) {
      const skipped = `${left} ${left === 1 ? 'picture was' : 'pictures were'} not added: the cover holds ${MAX_COVER_PICTURES}.`;
      fail(new Error(failure instanceof Error ? `${failure.message} ${skipped}` : skipped));
    } else if (failure !== null) {
      fail(failure);
    }
  };

  /** Every slot has its buttons all the time, so the focus can go to one before the pictures are redrawn. */
  const focus = (action: 'add' | 'left' | 'right', slot: number) =>
    listRef.current?.querySelector<HTMLButtonElement>(`[data-slot="${action}-${slot}"]`)?.focus();

  const full = kind === 'full';
  const needsPicture = enabled && full && pictures.length === 0;
  const hint = needsPicture
    ? 'Add a picture for the full page cover.'
    : full
      ? 'The first picture fills the whole sheet, without frame or title block. Edges may be cropped.'
      : `PNG or JPEG, up to ${MAX_COVER_PICTURES}. Arranged automatically, nothing is cropped.`;

  return (
    <PdfSection
      title="Cover"
      actions={
        <span className="text-caption text-fg-muted tabular">
          {pictures.length} of {MAX_COVER_PICTURES} pictures
        </span>
      }
    >
      <Checkbox checked={enabled} onChange={onEnabledChange}>
        Add cover page
      </Checkbox>
      <SegmentedControl
        fullWidth
        aria-label="Cover page kind"
        options={[
          { value: 'title', label: 'Title and images', disabled: !enabled },
          { value: 'full', label: 'Full page image', disabled: !enabled },
        ]}
        value={kind}
        onChange={onKindChange}
      />
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        aria-label="Cover picture file"
        className="hidden"
        onChange={(e) => {
          // Copied before the value is reset, which empties the list
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) void load(files);
        }}
      />
      <div className="relative">
        <ul ref={listRef} aria-label="Cover pictures" className="grid grid-cols-4 gap-2">
          {SLOTS.map((slot) => {
            const picture = pictures[slot];
            const number = slot + 1;
            const next = slot === pictures.length;
            const loading = slot === loadingSlot;
            // The focus goes with the picture, so it can be moved further
            const move = (step: -1 | 1) => {
              if (!picture) return;
              focus(step < 0 ? 'left' : 'right', slot + step);
              coverPictureStore.update((list) => movePicture(list, picture.id, step));
            };
            const remove = () => {
              if (!picture) return;
              // The last one leaves an empty slot: its Add button takes the focus
              if (slot === pictures.length - 1) focus('add', slot);
              coverPictureStore.update((list) => removePicture(list, picture.id));
            };
            const canLeft = picture !== undefined && slot > 0;
            const canRight = picture !== undefined && slot < pictures.length - 1;
            // Empty slots are no keyboard stops, except the one that adds the next picture
            const tabIndex = picture ? 0 : -1;
            // Dimmed: nothing is printed from it (cover off, or not the first one on a full page cover)
            const unused = picture !== undefined && (!enabled || (full && slot > 0));
            return (
              <li key={slot} className={`flex min-w-0 flex-col gap-1 ${unused ? 'opacity-40' : ''}`}>
                <button
                  type="button"
                  data-slot={`add-${slot}`}
                  tabIndex={picture || next ? 0 : -1}
                  disabled={!enabled}
                  aria-disabled={!picture && !next}
                  aria-busy={loading || undefined}
                  aria-label={`${picture ? 'Replace' : 'Add'} picture ${number}`}
                  onClick={() => (picture || next) && pick(slot)}
                  className={`relative flex aspect-[16/10] w-full cursor-pointer items-center justify-center gap-1 overflow-hidden rounded-control-sm border border-field-line bg-field text-caption text-fg-subtle hover:border-control-hover disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:border-field-line aria-disabled:cursor-default aria-disabled:hover:border-field-line ${
                    picture ? '' : 'border-dashed'
                  }`}
                >
                  {loading ? (
                    <Loader2 size={16} aria-hidden className="animate-spin" />
                  ) : picture ? (
                    // As printed: cropped on a full page cover, whole otherwise
                    <img
                      src={picture.dataUrl}
                      alt=""
                      className={`size-full ${full ? 'object-cover' : 'object-contain'}`}
                    />
                  ) : (
                    next && (
                      <>
                        <Plus size={16} aria-hidden />
                        Add
                      </>
                    )
                  )}
                  {full && slot === 0 && (
                    <span
                      aria-hidden
                      className="absolute left-0.5 top-0.5 rounded-chip bg-primary px-1 text-caption text-primary-fg"
                    >
                      1
                    </span>
                  )}
                </button>
                <div className="flex justify-between">
                  <IconButton
                    data-slot={`left-${slot}`}
                    tabIndex={tabIndex}
                    label={`Move picture ${number} left`}
                    icon={<ChevronLeft size={16} aria-hidden />}
                    disabled={!enabled}
                    aria-disabled={!canLeft}
                    className={LIMIT_CLASS}
                    onClick={() => canLeft && move(-1)}
                  />
                  <IconButton
                    danger
                    tabIndex={tabIndex}
                    label={`Remove picture ${number}`}
                    icon={<Trash2 size={16} aria-hidden />}
                    disabled={!enabled}
                    aria-disabled={!picture}
                    className={LIMIT_CLASS}
                    onClick={remove}
                  />
                  <IconButton
                    data-slot={`right-${slot}`}
                    tabIndex={tabIndex}
                    label={`Move picture ${number} right`}
                    icon={<ChevronRight size={16} aria-hidden />}
                    disabled={!enabled}
                    aria-disabled={!canRight}
                    className={LIMIT_CLASS}
                    onClick={() => canRight && move(1)}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {message && <UploadErrorMessage ref={alertRef} message={message} />}
      </div>
      {/* Two lines are reserved for every hint */}
      <p className={`h-8 overflow-hidden text-caption ${needsPicture ? 'text-warning' : 'text-fg-subtle'}`}>{hint}</p>
    </PdfSection>
  );
}
