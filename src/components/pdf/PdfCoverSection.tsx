import { useRef, useState } from 'react';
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
  /** The picture the open file dialog replaces; null adds one. */
  const replacing = useRef<string | null>(null);
  const [loadingSlot, setLoadingSlot] = useState<number | null>(null);
  const { message, alertRef, fail, clear } = useUploadError(revision);

  const pick = (slot: number) => {
    if (loadingSlot !== null) return;
    replacing.current = pictures[slot]?.id ?? null;
    inputRef.current?.click();
  };

  const load = async (file: File) => {
    const target = replacing.current;
    const at = pictures.findIndex((p) => p.id === target);
    setLoadingSlot(at >= 0 ? at : pictures.length);
    clear();
    try {
      const picture = await loadCoverPicture(file);
      coverPictureStore.update((list) =>
        list.some((p) => p.id === target) ? replacePicture(list, target!, picture) : addPicture(list, picture),
      );
    } catch (error) {
      fail(error);
    }
    setLoadingSlot(null);
  };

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
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void load(file);
        }}
      />
      <div className="relative">
        <ul aria-label="Cover pictures" className="grid grid-cols-4 gap-2">
          {SLOTS.map((slot) => {
            const picture = pictures[slot];
            const number = slot + 1;
            const next = slot === pictures.length;
            const loading = slot === loadingSlot;
            const move = (step: -1 | 1) => {
              if (picture) coverPictureStore.update((list) => movePicture(list, picture.id, step));
            };
            const canLeft = picture !== undefined && slot > 0;
            const canRight = picture !== undefined && slot < pictures.length - 1;
            return (
              // Only the first picture is printed on a full page cover
              <li key={slot} className={`flex min-w-0 flex-col gap-1 ${full && slot > 0 && picture ? 'opacity-40' : ''}`}>
                <button
                  type="button"
                  disabled={!enabled}
                  aria-disabled={!picture && !next}
                  aria-busy={loading || undefined}
                  aria-label={`${picture ? 'Replace' : 'Add'} picture ${number}`}
                  onClick={() => (picture || next) && pick(slot)}
                  className={`flex aspect-[16/10] w-full cursor-pointer items-center justify-center gap-1 overflow-hidden rounded-control-sm border border-field-line bg-field text-caption text-fg-subtle hover:border-control-hover disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:border-field-line aria-disabled:cursor-default aria-disabled:hover:border-field-line ${
                    picture ? '' : 'border-dashed'
                  }`}
                >
                  {loading ? (
                    <Loader2 size={16} aria-hidden className="animate-spin" />
                  ) : picture ? (
                    <img src={picture.dataUrl} alt="" className="size-full object-cover" />
                  ) : (
                    next && (
                      <>
                        <Plus size={16} aria-hidden />
                        Add
                      </>
                    )
                  )}
                </button>
                <div className="flex justify-between">
                  <IconButton
                    label={`Move picture ${number} left`}
                    icon={<ChevronLeft size={16} aria-hidden />}
                    disabled={!enabled}
                    aria-disabled={!canLeft}
                    className={LIMIT_CLASS}
                    onClick={() => canLeft && move(-1)}
                  />
                  <IconButton
                    danger
                    label={`Remove picture ${number}`}
                    icon={<Trash2 size={16} aria-hidden />}
                    disabled={!enabled}
                    aria-disabled={!picture}
                    className={LIMIT_CLASS}
                    onClick={() => picture && coverPictureStore.update((list) => removePicture(list, picture.id))}
                  />
                  <IconButton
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
