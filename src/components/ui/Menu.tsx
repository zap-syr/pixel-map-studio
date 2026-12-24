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
  | { type: 'item'; id: string; label: string; icon?: ReactNode; shortcut?: string; danger?: boolean; disabled?: boolean; onSelect: () => void }
  | { type: 'separator'; id: string };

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
}: MenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const typeahead = useRef({ buffer: '', at: 0 });
  const [open, setOpen] = useState(false);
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

  const itemNodes = (): HTMLElement[] => Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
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
    if (refocus) triggerRef.current?.focus();
  };

  // Move the focus into the menu once it is placed
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      const nodes = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)');
      if (!nodes || nodes.length === 0) return;
      (focusStart === 'first' ? nodes[0] : nodes[nodes.length - 1])?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open, focusStart]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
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
    setOpen((o) => !o);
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
          className={`${menuClassName} ${popoverClass}`}
        >
          {entries.map((entry) =>
            entry.type === 'separator' ? (
              <div key={entry.id} role="separator" className="my-1 h-px bg-line" />
            ) : (
              <button
                key={entry.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={entry.disabled}
                onPointerMove={(e) => e.currentTarget.focus({ preventScroll: true })}
                onClick={() => {
                  close(true);
                  entry.onSelect();
                }}
                className={`flex h-control w-full cursor-pointer items-center gap-2 rounded-control-sm px-2.5 text-left text-body outline-none focus:bg-hover disabled:cursor-not-allowed disabled:text-fg-disabled ${
                  entry.danger ? 'text-danger' : 'text-fg'
                }`}
              >
                <span className="flex size-4 shrink-0 items-center justify-center">{entry.icon}</span>
                <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                {entry.shortcut && (
                  <span className="shrink-0 pl-4 text-caption text-fg-subtle">{formatShortcut(entry.shortcut, mac)}</span>
                )}
              </button>
            ),
          )}
        </FloatingLayer>
      )}
    </>
  );
}
