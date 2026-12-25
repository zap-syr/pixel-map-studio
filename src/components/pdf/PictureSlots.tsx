import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, ImageOff, Loader2, Plus, Trash2 } from 'lucide-react';
import { describeFilledSlots, fillSlots } from '../../lib/fillSlots';
import { runDetached } from '../../store/historyStamp';
import IconButton from '../ui/IconButton';
import { useUploadError } from './uploadError';

// aria-disabled instead of disabled: the button a picture was moved or removed with keeps the focus
const LIMIT_CLASS =
  'aria-disabled:cursor-not-allowed aria-disabled:text-fg-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-fg-disabled';

/** Behind a thumbnail, so that transparent parts and white pictures are told apart. */
const CHECKER_CLASS =
  'bg-[repeating-conic-gradient(var(--border-control)_0_25%,var(--border-control-hover)_0_50%)] bg-size-[8px_8px]';

export interface PictureSlotsHandle {
  /** Opens the file dialog for the picture in this slot. */
  replace: (slot: number) => void;
}

interface PictureSlotsProps<T> {
  /** The slots and what holds them ("cover", "page"), for the accessible names and messages. */
  holder: string;
  max: number;
  /** `dataUrl` is empty for a picture that could not be found, or is still being read. */
  pictures: ReadonlyArray<{ id: string; dataUrl: string; width: number; height: number }>;
  /** Pictures without data are still on their way, not missing. */
  loading?: boolean;
  /** The line under the slots; an upload message takes its place. */
  hint: { text: string; warning: boolean };
  load: (file: File) => Promise<T>;
  onAdd: (loaded: T[]) => void;
  onReplace: (id: string, loaded: T) => void;
  onMove: (id: string, step: -1 | 1) => void;
  onRemove: (id: string) => void;
  /** An upload message disappears with the next change of this value. */
  revision: unknown;
  disabled?: boolean;
  /** With it a click on a filled slot selects the picture instead of replacing it. */
  onSelect?: (id: string) => void;
  selectedId?: string;
  /** The thumbnails are cropped instead of shown whole. */
  crop?: boolean;
  /** Marks the first slot as the one that counts. */
  badge?: boolean;
  dimmed?: (slot: number) => boolean;
  checker?: boolean;
  ref?: Ref<PictureSlotsHandle>;
}

/** A row of picture slots with their move and remove buttons; every button has its place all the time. */
export default function PictureSlots<T>(props: PictureSlotsProps<T>) {
  const { holder, max, pictures, disabled = false, onSelect, selectedId, crop, badge, dimmed, checker, ref } = props;
  const { loading = false, hint } = props;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  /** The picture the open file dialog replaces; null adds pictures. */
  const replacing = useRef<string | null>(null);
  const [loadingSlot, setLoadingSlot] = useState<number | null>(null);
  const { message, alertRef, fail, clear } = useUploadError(props.revision);
  // Loading takes a while: what happens with the result is decided by the latest render
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const pick = (slot: number) => {
    const input = inputRef.current;
    if (loadingSlot !== null || !input) return;
    replacing.current = pictures[slot]?.id ?? null;
    input.multiple = replacing.current === null;
    input.click();
  };
  useImperativeHandle(ref, () => ({ replace: pick }));

  const load = async (files: File[]) => {
    const target = replacing.current;
    const at = pictures.findIndex((p) => p.id === target);
    setLoadingSlot(at >= 0 ? at : pictures.length);
    clear();
    const result = await fillSlots(files, at >= 0 ? 1 : max - pictures.length, props.load);
    const [first] = result.loaded;
    // Rendered at once: a change of the pictures clears the message, so it must come afterwards
    flushSync(() => {
      const now = latest.current;
      runDetached(() => {
        if (target !== null && now.pictures.some((p) => p.id === target)) {
          if (first !== undefined) now.onReplace(target, first);
        } else if (result.loaded.length > 0) {
          now.onAdd(result.loaded);
        }
      });
      setLoadingSlot(null);
    });
    const problem = describeFilledSlots(result, holder, max);
    if (problem) fail(new Error(problem));
  };

  /** Every slot has its buttons all the time, so the focus can go to one before the pictures are redrawn. */
  const focus = (action: 'add' | 'left' | 'right', slot: number) =>
    listRef.current?.querySelector<HTMLButtonElement>(`[data-slot="${action}-${slot}"]`)?.focus();

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg"
        aria-label={`${holder} picture file`}
        className="hidden"
        onChange={(e) => {
          // Copied before the value is reset, which empties the list
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length > 0) void load(files);
        }}
      />
      <ul ref={listRef} aria-label={`Pictures of the ${holder}`} className="grid grid-cols-4 gap-2">
        {Array.from({ length: max }, (_, slot) => {
          const picture = pictures[slot];
          const number = slot + 1;
          const next = slot === pictures.length;
          const selected = picture !== undefined && picture.id === selectedId;
          // The focus goes with the picture, so it can be moved further
          const move = (step: -1 | 1) => {
            if (!picture) return;
            focus(step < 0 ? 'left' : 'right', slot + step);
            props.onMove(picture.id, step);
          };
          const remove = () => {
            if (!picture) return;
            // The last one leaves an empty slot: its Add button takes the focus
            if (slot === pictures.length - 1) focus('add', slot);
            props.onRemove(picture.id);
          };
          const canLeft = picture !== undefined && slot > 0;
          const canRight = picture !== undefined && slot < pictures.length - 1;
          // Empty slots are no keyboard stops, except the one that adds the next picture
          const tabIndex = picture ? 0 : -1;
          const action = !picture ? 'Add' : onSelect ? 'Select' : 'Replace';
          return (
            <li key={slot} className="flex min-w-0 flex-col gap-1">
              <button
                type="button"
                data-slot={`add-${slot}`}
                tabIndex={picture || next ? 0 : -1}
                disabled={disabled}
                aria-disabled={!picture && !next}
                aria-busy={slot === loadingSlot || undefined}
                aria-pressed={picture && onSelect ? selected : undefined}
                aria-label={`${action} picture ${number}${
                  picture && !picture.dataUrl ? (loading ? ', loading' : ', file missing') : ''
                }`}
                onClick={() => {
                  if (picture && onSelect) onSelect(picture.id);
                  else if (picture || next) pick(slot);
                }}
                className={`relative flex aspect-[16/10] w-full cursor-pointer items-center justify-center gap-1 overflow-hidden rounded-control-sm border border-field-line bg-field text-caption text-fg-subtle hover:border-control-hover disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:border-field-line aria-disabled:cursor-default aria-disabled:hover:border-field-line ${
                  picture ? '' : 'border-dashed'
                } ${picture && dimmed?.(slot) ? 'opacity-40' : ''} ${selected ? 'outline-2 outline-offset-1 outline-primary' : ''}`}
              >
                {slot === loadingSlot || (loading && picture && !picture.dataUrl) ? (
                  <Loader2 size={16} aria-hidden className="animate-spin" />
                ) : picture ? (
                  picture.dataUrl ? (
                    // As large as the picture shows, so the checkerboard lies under it only
                    <img
                      src={picture.dataUrl}
                      alt=""
                      style={crop ? undefined : { aspectRatio: `${picture.width} / ${picture.height}` }}
                      className={`${
                        crop ? 'size-full object-cover' : picture.width / picture.height > 1.6 ? 'w-full' : 'h-full'
                      } ${checker ? CHECKER_CLASS : ''}`}
                    />
                  ) : (
                    <ImageOff size={16} aria-hidden className="text-warning" />
                  )
                ) : (
                  next && (
                    <>
                      <Plus size={16} aria-hidden />
                      Add
                    </>
                  )
                )}
                {badge && slot === 0 && (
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
                  disabled={disabled}
                  aria-disabled={!canLeft}
                  className={LIMIT_CLASS}
                  onClick={() => canLeft && move(-1)}
                />
                <IconButton
                  danger
                  tabIndex={tabIndex}
                  label={`Remove picture ${number}`}
                  icon={<Trash2 size={16} aria-hidden />}
                  disabled={disabled}
                  aria-disabled={!picture}
                  className={LIMIT_CLASS}
                  onClick={remove}
                />
                <IconButton
                  data-slot={`right-${slot}`}
                  tabIndex={tabIndex}
                  label={`Move picture ${number} right`}
                  icon={<ChevronRight size={16} aria-hidden />}
                  disabled={disabled}
                  aria-disabled={!canRight}
                  className={LIMIT_CLASS}
                  onClick={() => canRight && move(1)}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {/* Two lines are reserved: an upload message covers nothing and moves nothing */}
      <p
        ref={alertRef}
        role={message ? 'alert' : undefined}
        className={`mt-2.5 h-8 overflow-hidden text-caption ${
          message ? 'text-danger' : hint.warning ? 'text-warning' : 'text-fg-subtle'
        }`}
      >
        {message ?? hint.text}
      </p>
    </div>
  );
}
