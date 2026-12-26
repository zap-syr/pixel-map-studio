import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  type RefObject,
} from 'react';
import { ChevronRight, MoreHorizontal } from 'lucide-react';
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
import Tooltip from './Tooltip';

export interface MenuItem {
  type: 'item';
  id: string;
  label: string;
  /** Said after the label in a quieter tone, and kept where the label is cut. */
  detail?: string;
  /** The whole of what the row shortens, shown beside it. */
  tooltip?: string;
  /** Can be chosen, but is not as it should be. */
  dimmed?: boolean;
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

interface MenuSeparator {
  type: 'separator';
  id: string;
}

/** An item with a list beside it. */
export interface MenuSubmenu {
  type: 'submenu';
  id: string;
  label: string;
  icon?: ReactNode;
  /** The list beside has no further lists. */
  items: ReadonlyArray<MenuItem | MenuSeparator>;
  /** Width of that list. */
  menuClassName: string;
  onOpen?: () => void;
}

export type MenuEntry = MenuItem | MenuSubmenu | MenuSeparator;

type Row = MenuItem | MenuSubmenu;

const ITEM_SELECTOR = '[role^="menuitem"]';
const ITEM_ROLES = { radio: 'menuitemradio', checkbox: 'menuitemcheckbox' } as const;
/** How long the pointer may be on another item, on its way to the list beside, before that closes. */
const SUBMENU_LEAVE_MS = 300;

const nodesOf = (list: HTMLElement | null): HTMLElement[] =>
  Array.from(list?.querySelectorAll<HTMLElement>(ITEM_SELECTOR) ?? []);

/** Arrows, Home, End and typing move through the rows of a list; false for every other key. */
function moveFocus(
  e: KeyboardEvent,
  list: HTMLElement | null,
  entries: ReadonlyArray<MenuEntry>,
  typeahead: RefObject<{ buffer: string; at: number }>,
): boolean {
  const rows = entries.filter((entry): entry is Row => entry.type !== 'separator');
  const disabled = rows.map((row) => row.type === 'item' && row.disabled === true);
  const nodes = nodesOf(list);
  const current = nodes.findIndex((node) => node === document.activeElement);
  let next: number;
  if (isTypeaheadKey(e)) {
    const buffer = appendTypeahead(typeahead.current.buffer, typeahead.current.at, e.timeStamp, e.key);
    typeahead.current = { buffer, at: e.timeStamp };
    next = findTypeaheadMatch(rows.map((row) => row.label), disabled, buffer, current);
  } else if (e.key === 'ArrowDown') next = nextEnabledIndex(disabled, current, 1, true);
  else if (e.key === 'ArrowUp') next = nextEnabledIndex(disabled, current, -1, true);
  else if (e.key === 'Home') next = firstEnabledIndex(disabled);
  else if (e.key === 'End') next = lastEnabledIndex(disabled);
  else return false;
  nodes[next]?.focus();
  e.preventDefault();
  return true;
}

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
 * An item with a list beside opens it on hover, or with Right, Enter or Space; Left or Escape goes back.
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

  /** The list beside that is open; `focus` when a key opened it. */
  const [sub, setSub] = useState<{ id: string; focus: boolean } | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const subAnchor = useRef<HTMLButtonElement | null>(null);
  const subLeaving = useRef<number | undefined>(undefined);
  if (!open && sub) setSub(null);
  // The list beside is measured at its item, which still moves while the root list fades in: measured again then
  const [, setRootSettled] = useState(0);
  const submenu = items.find((entry): entry is MenuSubmenu => entry.type === 'submenu' && entry.id === sub?.id);

  const stayInSub = () => {
    window.clearTimeout(subLeaving.current);
    subLeaving.current = undefined;
  };
  const openSub = (entry: MenuSubmenu, row: HTMLButtonElement, focus: boolean) => {
    stayInSub();
    subAnchor.current = row;
    if (sub?.id !== entry.id) entry.onOpen?.();
    else if (!focus) return;
    setSub({ id: entry.id, focus });
  };
  const leaveSub = () => {
    if (!sub || subLeaving.current !== undefined) return;
    subLeaving.current = window.setTimeout(() => {
      subLeaving.current = undefined;
      setSub(null);
    }, SUBMENU_LEAVE_MS);
  };
  const closeSub = () => {
    stayInSub();
    setSub(null);
    subAnchor.current?.focus();
  };
  useEffect(() => () => window.clearTimeout(subLeaving.current), []);

  // Opened by a key: the focus goes into the list once it is placed
  useEffect(() => {
    if (!sub?.focus) return;
    const frame = requestAnimationFrame(() => nodesOf(subRef.current).find((node) => !node.matches(':disabled'))?.focus());
    return () => cancelAnimationFrame(frame);
  }, [sub]);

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
      if (subRef.current?.contains(target)) return;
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
    // A list that is open beside closes first
    if (sub && (e.key === 'Escape' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      e.stopPropagation();
      closeSub();
      return;
    }
    const focused = items.find((entry) => entry.id === (e.target as HTMLElement).dataset['entry']);
    if (focused?.type === 'submenu' && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      e.stopPropagation();
      openSub(focused, e.target as HTMLButtonElement, true);
      return;
    }
    if (moveFocus(e, menuRef.current, items, typeahead)) {
      stayInSub();
      setSub(null);
      return;
    }
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
        if (!onSideKey) return;
        e.stopPropagation();
        onSideKey(e.key === 'ArrowRight' ? 1 : -1);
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

  const onSubKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!submenu) return;
    if (closesOn?.(e.nativeEvent)) {
      close(true);
      return;
    }
    if (moveFocus(e, subRef.current, submenu.items, typeahead)) return;
    switch (e.key) {
      case 'ArrowLeft':
      case 'Escape':
        closeSub();
        break;
      case 'ArrowRight':
        if (!onSideKey) return;
        onSideKey(1);
        break;
      case 'Tab':
        close(true);
        return;
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const toggle = () => {
    setFocusStart('first');
    setOpen(!open);
  };

  /** `beside`: a row of the list beside, which opens none itself. */
  const renderEntry = (entry: MenuEntry, beside: boolean) => {
    if (entry.type === 'separator') return <div key={entry.id} role="separator" className="my-1 h-px bg-line" />;
    const item = entry.type === 'item' ? entry : undefined;
    const list = entry.type === 'submenu' ? entry : undefined;
    const off = item?.disabled === true;
    const quiet = off || item?.dimmed === true;
    const color = quiet ? 'text-fg-disabled' : item?.danger ? 'text-danger' : 'text-fg';
    const button = (
      <button
        key={entry.id}
        type="button"
        data-entry={entry.id}
        role={item?.kind ? ITEM_ROLES[item.kind] : 'menuitem'}
        aria-checked={item?.kind ? item.checked === true : undefined}
        aria-haspopup={list ? 'menu' : undefined}
        aria-expanded={list ? sub?.id === list.id : undefined}
        tabIndex={-1}
        disabled={off}
        onPointerMove={
          keepFocus
            ? undefined
            : (e) => {
                e.currentTarget.focus({ preventScroll: true });
                if (beside) return;
                if (list) openSub(list, e.currentTarget, false);
                else leaveSub();
              }
        }
        onClick={(e) => {
          // A click of the keyboard has no detail
          if (list) openSub(list, e.currentTarget, e.detail === 0);
          else {
            close(!keepFocus);
            item?.onSelect();
          }
        }}
        className={`flex h-control w-full cursor-pointer items-center gap-2 rounded-control-sm px-2.5 text-left text-body outline-none focus:bg-hover disabled:cursor-not-allowed ${
          keepFocus ? 'enabled:hover:bg-hover' : ''
        } ${list && sub?.id === list.id ? 'bg-hover' : ''} ${color}`}
      >
        <span className="flex size-4 shrink-0 items-center justify-center">{entry.icon}</span>
        {item?.detail ? (
          // Each takes what it needs while there is room; only then both are cut
          <span className="grid min-w-0 flex-1 grid-cols-[repeat(2,minmax(0,max-content))] gap-1">
            <span className="truncate">{entry.label}</span>
            <span className={`truncate ${quiet ? '' : 'text-fg-subtle'}`}>{item.detail}</span>
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate">{entry.label}</span>
        )}
        {item?.shortcut && (
          <span className={`shrink-0 pl-4 text-caption ${off ? 'text-fg-disabled' : 'text-fg-subtle'}`}>
            {formatShortcut(item.shortcut, mac)}
          </span>
        )}
        {item?.trailing}
        {list && <ChevronRight size={16} aria-hidden className="shrink-0" />}
      </button>
    );
    if (!item?.tooltip) return button;
    return (
      <Tooltip
        key={entry.id}
        content={item.tooltip}
        side="right"
        // Past the padding of the list, level with the row
        offset={11}
        shift={-4}
        passThrough
        passEscape
        className="w-full"
      >
        {button}
      </Tooltip>
    );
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
          onTransitionEnd={() => setRootSettled((n) => n + 1)}
          onMouseDown={keepFocus ? (e) => e.preventDefault() : undefined}
          className={`${menuClassName} ${popoverClass}`}
        >
          {items.map((entry) => renderEntry(entry, false))}
        </FloatingLayer>
      )}
      {open && submenu && (
        // Beside the root list, not inside it: its keys must not reach that one
        <FloatingLayer
          key={submenu.id}
          ref={subRef}
          anchorRef={subAnchor}
          side="right"
          // Over the edge of the root list, its first row level with the item
          offset={1}
          shift={-5}
          // No width of its own: `menuClassName` says it
          maxHeight={400}
          role="menu"
          aria-label={submenu.label}
          onKeyDown={onSubKeyDown}
          onPointerEnter={stayInSub}
          className={`${submenu.menuClassName} ${popoverClass}`}
        >
          {submenu.items.map((entry) => renderEntry(entry, true))}
        </FloatingLayer>
      )}
    </>
  );
}
