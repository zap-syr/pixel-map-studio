import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import FloatingLayer from './FloatingLayer';
import {
  appendTypeahead,
  findTypeaheadMatch,
  firstEnabledIndex,
  isTypeaheadKey,
  lastEnabledIndex,
  moveEnabledBy,
  nextEnabledIndex,
} from './listNav';
import { fieldClass, popoverClass } from './styles';
import Tooltip from './Tooltip';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Shown in the closed field instead of the label. */
  triggerLabel?: string;
  /** Optional element before the label (for example a color swatch). */
  leading?: ReactNode;
  /** Secondary text, right aligned (for example "192 x 192 px"). */
  secondary?: string;
  disabled?: boolean;
  /** Text used for typeahead when it differs from the label. */
  typeaheadText?: string;
  /** Header over the first option of each group; an empty one draws only a line. */
  group?: string;
}

interface SelectProps<T extends string> {
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  /** Id of the trigger, so a <label htmlFor> can point at it. */
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

const PAGE_STEP = 10;
const MAX_LIST_HEIGHT = 360;
const MAX_LIST_WIDTH = 320;

/**
 * Custom listbox (ARIA select-only combobox). DOM focus stays on the trigger and the highlighted option is
 * announced through aria-activedescendant; the list is a portal popover that flips, shifts and scrolls.
 */
export default function Select<T extends string>({
  value,
  options,
  onChange,
  id,
  placeholder = 'Select',
  disabled = false,
  className = '',
  ...aria
}: SelectProps<T>) {
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const typeahead = useRef({ buffer: '', at: 0 });
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(-1);

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;
  const shown = selected?.triggerLabel ?? selected?.label ?? '';
  const disabledFlags = useMemo(() => options.map((o) => o.disabled === true), [options]);
  const texts = useMemo(() => options.map((o) => o.typeaheadText ?? o.label), [options]);
  const optionId = (i: number) => `${listId}-opt-${i}`;

  const openAt = (index: number) => {
    setHighlight(index);
    setOpen(true);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const commit = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (option.value !== value) onChange(option.value);
  };

  // Outside pointer press closes the list (the focus stays where the user clicked)
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  // Keep the highlighted option visible while moving with the keyboard
  useEffect(() => {
    if (!open || highlight < 0) return;
    listRef.current?.querySelector(`[id="${listId}-opt-${highlight}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, highlight, listId]);

  const typeaheadTarget = (key: string, timeStamp: number, from: number): number => {
    const now = timeStamp;
    const buffer = appendTypeahead(typeahead.current.buffer, typeahead.current.at, now, key);
    typeahead.current = { buffer, at: now };
    return findTypeaheadMatch(texts, disabledFlags, buffer, from);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const startIndex = selectedIndex >= 0 && !disabledFlags[selectedIndex] ? selectedIndex : firstEnabledIndex(disabledFlags);

    if (!open) {
      if (isTypeaheadKey(e)) {
        const hit = typeaheadTarget(e.key, e.timeStamp, selectedIndex);
        if (hit >= 0) openAt(hit);
        e.preventDefault();
        return;
      }
      switch (e.key) {
        case 'Enter':
        case ' ':
        case 'ArrowDown':
        case 'ArrowUp':
          openAt(startIndex);
          break;
        case 'Home':
          openAt(firstEnabledIndex(disabledFlags));
          break;
        case 'End':
          openAt(lastEnabledIndex(disabledFlags));
          break;
        default:
          return;
      }
      e.preventDefault();
      return;
    }

    if (isTypeaheadKey(e)) {
      const hit = typeaheadTarget(e.key, e.timeStamp, highlight);
      if (hit >= 0) setHighlight(hit);
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        if (e.altKey) close(false);
        else setHighlight(nextEnabledIndex(disabledFlags, highlight, 1, false));
        break;
      case 'ArrowUp':
        if (e.altKey) {
          commit(highlight);
          close(false);
        } else setHighlight(nextEnabledIndex(disabledFlags, highlight, -1, false));
        break;
      case 'PageDown':
        setHighlight(moveEnabledBy(disabledFlags, highlight, 1, PAGE_STEP));
        break;
      case 'PageUp':
        setHighlight(moveEnabledBy(disabledFlags, highlight, -1, PAGE_STEP));
        break;
      case 'Home':
        setHighlight(firstEnabledIndex(disabledFlags));
        break;
      case 'End':
        setHighlight(lastEnabledIndex(disabledFlags));
        break;
      case 'Enter':
      case ' ':
        commit(highlight);
        close(true);
        break;
      case 'Escape':
        // Do not let an enclosing dialog treat this Escape as its own
        e.stopPropagation();
        close(true);
        break;
      case 'Tab':
        // Selects the highlighted option and lets the focus move on
        commit(highlight);
        setOpen(false);
        return;
      default:
        return;
    }
    e.preventDefault();
  };

  return (
    <>
      <Tooltip content={open ? '' : shown} onlyWhenTruncated className="w-full min-w-0">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && highlight >= 0 ? optionId(highlight) : undefined}
          aria-label={aria['aria-label']}
          aria-labelledby={aria['aria-labelledby']}
          disabled={disabled}
          onClick={() => (open ? close(false) : openAt(selectedIndex >= 0 ? selectedIndex : firstEnabledIndex(disabledFlags)))}
          onKeyDown={onKeyDown}
          // Focus leaving the trigger for anything but the list closes it (list clicks keep the focus here anyway)
          onBlur={(e) => {
            const next = e.relatedTarget;
            if (next instanceof Node && listRef.current?.contains(next)) return;
            setOpen(false);
          }}
          className={`flex h-control min-w-0 cursor-pointer items-center gap-2 pr-2 text-left ${fieldClass} ${
            open ? 'border-accent!' : ''
          } ${className}`}
        >
          {selected?.leading}
          <span className={`min-w-0 flex-1 truncate ${selected ? '' : 'text-fg-subtle'}`}>{shown || placeholder}</span>
          <ChevronDown size={16} aria-hidden className={`shrink-0 text-fg-muted transition-transform duration-(--dur-2) ${open ? 'rotate-180' : ''}`} />
        </button>
      </Tooltip>

      {open && (
        <FloatingLayer
          ref={listRef}
          anchorRef={triggerRef}
          matchAnchorWidth
          maxWidth={MAX_LIST_WIDTH}
          maxHeight={MAX_LIST_HEIGHT}
          flipThreshold={240}
          id={listId}
          role="listbox"
          aria-label={aria['aria-label']}
          aria-labelledby={aria['aria-labelledby']}
          // Keeps the focus on the trigger while the pointer works in the list
          onMouseDown={(e) => e.preventDefault()}
          className={popoverClass}
        >
          {options.map((o, i) => {
            const isSelected = i === selectedIndex;
            const header = o.group !== undefined && o.group !== options[i - 1]?.group ? o.group : null;
            const row = (
              <div
                id={optionId(i)}
                role="option"
                aria-selected={isSelected}
                aria-disabled={o.disabled || undefined}
                onMouseMove={() => !o.disabled && highlight !== i && setHighlight(i)}
                onClick={() => {
                  if (o.disabled) return;
                  commit(i);
                  close(true);
                }}
                className={`flex h-control cursor-pointer items-center gap-2 rounded-control-sm pr-2 pl-2.5 text-body ${
                  o.disabled ? 'cursor-not-allowed text-fg-disabled' : 'text-fg'
                } ${i === highlight ? 'bg-hover' : ''}`}
              >
                {o.leading}
                <span className={`min-w-0 flex-1 truncate ${isSelected ? 'font-medium' : ''}`}>{o.label}</span>
                {o.secondary && <span className="shrink-0 text-caption text-fg-subtle tabular">{o.secondary}</span>}
                <span className="flex size-4 shrink-0 items-center justify-center text-accent">
                  {isSelected && <Check size={16} aria-hidden />}
                </span>
              </div>
            );
            return (
              <Fragment key={o.value}>
                {header === '' && <div role="presentation" className="my-1 h-px bg-line" />}
                {header && (
                  <div role="presentation" className="truncate px-2.5 pt-2 pb-1 text-caption font-medium text-fg-subtle">
                    {header}
                  </div>
                )}
                {row}
              </Fragment>
            );
          })}
        </FloatingLayer>
      )}
    </>
  );
}
