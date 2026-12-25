import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { MoreHorizontal } from 'lucide-react';
import FloatingLayer from './FloatingLayer';
import IconButton from './IconButton';
import type { Align } from './placement';
import {
  appendTypeahead,
  findTypeaheadMatch,
  firstEnabledIndex,
  isTypeaheadKey,
  lastEnabledIndex,
  nextEnabledIndex,
} from './listNav';
import { popoverClass } from './styles';
import { formatShortcut, isMacPlatform } from './textHelpers';

export type MenuEntry =
  | {
      type: 'item';
      id: string;
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      /** Where the shortcut stands: a mark that says what kind of command it is. */
      trailing?: ReactNode;
      /** One of a choice, or on and off; `checked` says which. */
      kind?: 'radio' | 'checkbox';
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      onSelect: () => void;
    }
  | { type: 'separator'; id: string };

const ITEM_SELECTOR = '[role^="menuitem"]';
const ITEM_ROLES = { radio: 'menuitemradio', checkbox: 'menuitemcheckbox' } as const;

/** What a custom trigger button must receive to drive the menu. */
export interface MenuTriggerProps {
  ref: Ref<HTMLButtonElement>;
  onClick: () => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
  'aria-haspopup': 'menu';
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
}

interface MenuProps {
  items: ReadonlyArray<MenuEntry>;
  /** Accessible name and tooltip of the "..." trigger, and the name of the menu. */
  label?: string;
  className?: string;
  /** Replaces the "..." button; the props go onto the button it renders. */
  renderTrigger?: (props: MenuTriggerProps) => ReactNode;
  /** Horizontal alignment of the menu to the trigger. */
  align?: Align;
  /** Width of the menu, where the default (as wide as its labels, at least 176 px) does not fit. */
  menuClassName?: string;
  /** Keys that close the menu and go on to whoever handles them (the shortcuts of its commands). */
  closesOn?: (e: globalThis.KeyboardEvent) => boolean;
  /** With `onOpenChange`, whether the menu is open is kept by the caller (a menu bar). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Left and Right in the menu, which in a menu bar go to the neighbor. */
  onSideKey?: (step: 1 | -1) => void;
  /**
   * The menu works on what has the focus (a text field with a selection), so the focus stays there: the menu is a
   * pointer menu then, and any key closes it.
   */
  keepFocus?: boolean;
}

/**
 * Dropdown menu (kebab "..."): items with icon, shortcut hint, danger style and separators. Focus moves into the
 * menu (roving items); arrows, Home/End and typeahead move, Enter or Space selects, Escape closes and returns focus.
 */
export default function Menu({
  items,
  label = 'More actions',
  className = '',
  renderTrigger,
  align = 'end',
  menuClassName = 'min-w-44',
  closesOn,
  open: openProp,
  onOpenChange,
  onSideKey,
  keepFocus = false,
}: MenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const typeahead = useRef({ buffer: '', at: 0 });
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = (next: boolean) => {
    if (openProp === undefined) setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [focusStart, setFocusStart] = useState<'first' | 'last'>('first');
  // A custom trigger reports its node through state, so no ref is handed out during render
  const [customTrigger, setCustomTrigger] = useState<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (customTrigger) triggerRef.current = customTrigger;
  }, [customTrigger]);
  const mac = isMacPlatform();

  const entries = items;
  const disabledFlags = useMemo(() => entries.map((e) => e.type === 'separator' || e.disabled === true), [entries]);
  const texts = useMemo(() => entries.map((e) => (e.type === 'item' ? e.label : '')), [entries]);

  const itemNodes = (): HTMLElement[] => Array.from(menuRef.current?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);
  const nodeIndexOfEntry = (entryIndex: number) => {
    let count = 0;
    for (let i = 0; i < entryIndex; i++) if (entries[i]?.type === 'item') count++;
    return count;
  };
  const focusEntry = (entryIndex: number) => {
    if (entryIndex >= 0) itemNodes()[nodeIndexOfEntry(entryIndex)]?.focus();
  };
  const currentEntry = (): number => {
    const active = document.activeElement;
    const nodes = itemNodes();
    const nodeIndex = nodes.findIndex((n) => n === active);
    if (nodeIndex < 0) return -1;
    let count = -1;
    for (let i = 0; i < entries.length; i++) {
      if (entries[i]?.type === 'item') count++;
      if (count === nodeIndex) return i;
    }
    return -1;
  };

  const close = (refocus: boolean) => {
    setOpen(false);
    setFocusStart('first');
    if (refocus) triggerRef.current?.focus();
  };

  // The outside press of the effect below, which keeps the handler of the last render
  const closeOutside = useRef(() => {});
  useLayoutEffect(() => {
    closeOutside.current = () => setOpen(false);
  });

  // With the focus left where it was, the keys are those of the field: they close the menu
  useEffect(() => {
    if (!open || !keepFocus) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if (e.key === 'Escape') {
        // Not for the field: its Escape would put the old value back
        e.preventDefault();
        e.stopPropagation();
      }
      closeOutside.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, keepFocus]);

  // Move the focus into the menu once it is placed
  useEffect(() => {
    if (!open || keepFocus) return;
    const frame = requestAnimationFrame(() => {
      const nodes = menuRef.current?.querySelectorAll<HTMLElement>(`${ITEM_SELECTOR}:not(:disabled)`);
      if (!nodes || nodes.length === 0) return;
      (focusStart === 'first' ? nodes[0] : nodes[nodes.length - 1])?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focusStart, keepFocus]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeOutside.current();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [open]);

  const onTriggerKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusStart(e.key === 'ArrowDown' ? 'first' : 'last');
      setOpen(true);
    }
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (closesOn?.(e.nativeEvent)) {
      close(true);
      return;
    }
    const current = currentEntry();
    if (isTypeaheadKey(e)) {
      const now = e.timeStamp;
      const buffer = appendTypeahead(typeahead.current.buffer, typeahead.current.at, now, e.key);
      typeahead.current = { buffer, at: now };
      focusEntry(findTypeaheadMatch(texts, disabledFlags, buffer, current));
      e.preventDefault();
      return;
    }
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        if (!onSideKey) return;
        e.stopPropagation();
        onSideKey(e.key === 'ArrowRight' ? 1 : -1);
        break;
      case 'ArrowDown':
        focusEntry(nextEnabledIndex(disabledFlags, current, 1, true));
        break;
      case 'ArrowUp':
        focusEntry(nextEnabledIndex(disabledFlags, current, -1, true));
        break;
      case 'Home':
        focusEntry(firstEnabledIndex(disabledFlags));
        break;
      case 'End':
        focusEntry(lastEnabledIndex(disabledFlags));
        break;
      case 'Escape':
        e.stopPropagation();
        close(true);
        break;
      case 'Tab':
        // Back to the trigger, so the default Tab action continues from there
        close(true);
        return;
      default:
        return;
    }
    e.preventDefault();
  };

  const toggle = () => {
    setFocusStart('first');
    setOpen(!open);
  };

  return (
    <>
      {renderTrigger ? (
        renderTrigger({
          ref: setCustomTrigger,
          onClick: toggle,
          onKeyDown: onTriggerKeyDown,
          'aria-haspopup': 'menu',
          'aria-expanded': open,
          'aria-controls': open ? menuId : undefined,
        })
      ) : (
        <IconButton
          ref={triggerRef}
          label={label}
          icon={<MoreHorizontal size={16} aria-hidden />}
          onClick={toggle}
          onKeyDown={onTriggerKeyDown}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          className={`${open ? 'bg-hover text-fg' : ''} ${className}`}
        />
      )}
      {open && (
        <FloatingLayer
          ref={menuRef}
          anchorRef={triggerRef}
          align={align}
          maxWidth={320}
          maxHeight={400}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
          className={`${menuClassName} ${popoverClass}`}
        >
          {entries.map((entry) =>
            entry.type === 'separator' ? (
              <div key={entry.id} role="separator" className="my-1 h-px bg-line" />
            ) : (
              <button
                key={entry.id}
                type="button"
                role={entry.kind ? ITEM_ROLES[entry.kind] : 'menuitem'}
                aria-checked={entry.kind ? entry.checked === true : undefined}
                tabIndex={-1}
                disabled={entry.disabled}
                onPointerMove={keepFocus ? undefined : (e) => e.currentTarget.focus({ preventScroll: true })}
                onClick={() => {
                  close(!keepFocus);
                  entry.onSelect();
                }}
                className={`flex h-control w-full cursor-pointer items-center gap-2 rounded-control-sm px-2.5 text-left text-body outline-none focus:bg-hover disabled:cursor-not-allowed disabled:text-fg-disabled ${
                  keepFocus ? 'enabled:hover:bg-hover' : ''
                } ${entry.danger ? 'text-danger' : 'text-fg'}`}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">{entry.icon}</span>
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                {entry.shortcut && (
                  <span className={`shrink-0 pl-4 text-caption ${entry.disabled ? 'text-fg-disabled' : 'text-fg-subtle'}`}>
                    {formatShortcut(entry.shortcut, mac)}
                  </span>
                )}
                {entry.trailing}
              </button>
            ),
          )}
        </FloatingLayer>
      )}
    </>
  );
}
