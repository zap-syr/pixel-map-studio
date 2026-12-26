/**
 * The menus of the window: File, Edit, View and Help, as a menu bar of Windows behaves. The desktop app on macOS has
 * them in the system menu instead. File comes with its items from FileMenu, the others are run from here.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowUpRight, Check, Copy, Redo2, Trash2, Undo2 } from 'lucide-react';
import {
  appMenus,
  editMenu,
  matchHistoryShortcut,
  matchViewShortcut,
  type AppMenu,
  type EditCommandId,
  type MenuName,
} from '../lib/appCommands';
import { openDialogs } from '../lib/dialogStack';
import { isTextEntry } from '../lib/domFocus';
import { getListKeyAction } from '../lib/listKeys';
import { createPressedFocus, menuBarTarget } from '../lib/menuBarKeys';
import { getMenuPlatform } from '../lib/platform';
import { editFocus, getEditState, getEditTarget, runEdit, runEditFrom, setEditFocus, subscribeEdit } from '../store/editStore';
import { runViewCommand, runViewCommandFrom, type ViewOrHelpId } from '../store/viewCommands';
import { useViewState, viewStore, type ViewState } from '../store/viewStore';
import AboutDialog from './AboutDialog';
import Button from './ui/Button';
import Menu, { type MenuEntry } from './ui/Menu';
import { isMacPlatform } from './ui/textHelpers';

interface MenuBarProps {
  fileItems: MenuEntry[];
  /** Whether a key is a shortcut of File. */
  isFileShortcut: (e: globalThis.KeyboardEvent) => boolean;
  /** A command is about to run, and the focus is back on its button. */
  onReturn: () => void;
}

const EXTERNAL_MARK = (
  <span className="flex shrink-0 pl-4 text-fg-subtle">
    <ArrowUpRight size={14} aria-hidden />
    <span className="sr-only">, opens in browser</span>
  </span>
);

const EDIT_ICONS: Partial<Record<EditCommandId, ReactNode>> = {
  undo: <Undo2 size={16} aria-hidden />,
  redo: <Redo2 size={16} aria-hidden />,
  duplicate: <Copy size={16} aria-hidden />,
  delete: <Trash2 size={16} aria-hidden />,
};

/** The items of Edit, for what has the focus at the moment. */
function editItems(platform: ReturnType<typeof getMenuPlatform>, onReturn: () => void): MenuEntry[] {
  const focus = editFocus();
  const state = getEditState(focus);
  // In a text field "Delete" takes text, not screens
  const target = focus instanceof HTMLElement && isTextEntry(focus) ? null : getEditTarget(focus);
  const { canvas, output, chain, circuit } = target ?? {};
  return editMenu(platform, { canvas, output, chain, circuit, mac: isMacPlatform() }).map((entry) => {
    if (entry.type === 'separator') return entry;
    const { id, label, shortcut } = entry;
    return {
      type: 'item',
      id,
      label,
      shortcut,
      icon: EDIT_ICONS[id],
      disabled: !state[id],
      onSelect: () => {
        onReturn();
        runEdit(id);
      },
    };
  });
}

/** The command of a list or canvas key, which closes Edit like the shortcut of any menu. */
function matchEditKey(e: globalThis.KeyboardEvent): EditCommandId | null {
  const action = getListKeyAction(e, isMacPlatform());
  return action === 'delete' || action === 'duplicate' || action === 'selectAll' ? action : null;
}

function isDisabled(id: ViewOrHelpId, view: ViewState): boolean {
  if (id === 'zoomIn') return !view.zoomIn;
  if (id === 'zoomOut') return !view.zoomOut;
  if (id === 'fit' || id === 'actualSize') return !view.zoomable;
  return id === 'shortcuts' && !view.shortcuts;
}

function isChecked(id: ViewOrHelpId, view: ViewState): boolean {
  if (id === 'densityComfortable') return view.density === 'comfortable';
  if (id === 'densityCompact') return view.density === 'compact';
  return id === 'fullScreen' && view.fullScreen;
}

export default function MenuBar({ fileItems, isFileShortcut, onReturn }: MenuBarProps) {
  const platform = getMenuPlatform();
  const menus = appMenus(platform);
  const labels = menus.map((menu) => menu.label);
  const view = useViewState();
  const [openMenu, setOpenMenu] = useState<MenuName | null>(null);
  /** The one button of the bar that Tab reaches: the last that had the focus. */
  const [tabStop, setTabStop] = useState<MenuName>('file');
  const barRef = useRef<HTMLDivElement | null>(null);
  const [pressedFocus] = useState(() => createPressedFocus<Element>());

  const buttons = () => Array.from(barRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  /** To the button at `index`, with its menu open when one was. */
  const goTo = (index: number, open: boolean) => {
    const menu = menus[index];
    if (!menu) return;
    buttons()[index]?.focus();
    if (open) setOpenMenu(menu.id);
  };

  // A dialog or a question closes the menu. The focus goes to its button first: a question on top of everything
  // hands it back to what had it
  useEffect(() => {
    if (!openMenu) return;
    return openDialogs.onOpen(() => {
      barRef.current?.querySelector<HTMLElement>(`[data-menu="${openMenu}"]`)?.focus();
      setOpenMenu(null);
    });
  }, [openMenu]);

  // What Edit can do may change while it is open (a toast that times out, a view that has just loaded)
  const [, setEditVersion] = useState(0);
  useEffect(() => {
    if (openMenu !== 'edit') {
      setEditFocus(null);
      return;
    }
    return subscribeEdit(() => setEditVersion((version) => version + 1));
  }, [openMenu]);

  // In a text field the menu leaves the focus there: taking it away would commit what is typed
  const focused = openMenu === 'edit' ? editFocus() : null;
  const inText = focused instanceof HTMLElement && isTextEntry(focused);

  const items = (menu: AppMenu): MenuEntry[] => {
    if (menu.id === 'file') return fileItems;
    // Read only while open: what is focused and selected counts then
    if (menu.id === 'edit') return openMenu === 'edit' ? editItems(platform, onReturn) : [];
    return menu.entries.map((entry) => {
      if (entry.type === 'separator') return entry;
      const id = entry.id as ViewOrHelpId;
      const checked = entry.kind !== undefined && isChecked(id, view);
      return {
        type: 'item',
        id,
        label: entry.label,
        shortcut: entry.shortcut,
        kind: entry.kind,
        checked,
        icon: checked ? <Check size={16} aria-hidden /> : null,
        trailing: entry.url ? EXTERNAL_MARK : undefined,
        disabled: isDisabled(id, view),
        onSelect: () => {
          onReturn();
          runViewCommand(id);
        },
      };
    });
  };

  /** A key of a command pressed in an open menu: the menu closes, and the command runs. */
  const closesOn = (e: globalThis.KeyboardEvent) => {
    if (isFileShortcut(e)) return true;
    const history = matchHistoryShortcut(e, isMacPlatform());
    const edit = history ?? (openMenu === 'edit' ? matchEditKey(e) : null);
    if (edit) {
      e.preventDefault();
      runEditFrom('key', edit);
      return true;
    }
    const match = matchViewShortcut(e, platform);
    if (!match) return false;
    // Claimed, so that the listener of the window does not run it too
    e.preventDefault();
    if (!(match.id === 'fullScreen' && e.repeat)) runViewCommandFrom('key', match.id);
    return true;
  };

  const onBarKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // The keys of an open menu bubble here too, out of its portal
    const from = buttons().indexOf(e.target as HTMLButtonElement);
    if (from < 0) return;
    if (e.key === 'Escape' && openMenu) setOpenMenu(null);
    else {
      const to = menuBarTarget(e, labels, from);
      if (to === null) return;
      goTo(to, openMenu !== null);
    }
    // Arrows and letters belong to the bar, not to the canvas behind it
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={barRef} role="menubar" aria-label="Main menu" className="flex shrink-0" onKeyDown={onBarKeyDown}>
      {menus.map((menu, index) => (
        <Menu
          key={menu.id}
          label={menu.label}
          align="start"
          menuClassName="min-w-60"
          items={items(menu)}
          closesOn={closesOn}
          keepFocus={menu.id === 'edit' && inText}
          open={openMenu === menu.id}
          // A menu that closes must not take the one that was opened meanwhile with it
          onOpenChange={(open) => setOpenMenu((current) => (open ? menu.id : current === menu.id ? null : current))}
          onSideKey={(step) => goTo((index + step + menus.length) % menus.length, true)}
          renderTrigger={(props) => (
            <Button
              {...props}
              role="menuitem"
              data-menu={menu.id}
              tabIndex={tabStop === menu.id ? 0 : -1}
              onFocus={() => setTabStop(menu.id)}
              onPointerEnter={() => {
                if (openMenu && openMenu !== menu.id) goTo(index, true);
              }}
              // Edit works on what has the focus before the press takes it: a text field keeps it
              {...(menu.id === 'edit' && {
                onPointerDown: (e: PointerEvent) => {
                  const active = document.activeElement;
                  pressedFocus.press(e.button, barRef.current?.contains(active) ? null : active);
                },
                onMouseDown: (e: MouseEvent) => {
                  const active = document.activeElement;
                  if (e.button === 0 && active instanceof HTMLElement && isTextEntry(active)) e.preventDefault();
                },
                onClick: (e: MouseEvent) => {
                  setEditFocus(pressedFocus.take(e.detail));
                  props.onClick();
                },
              })}
              variant="ghost"
              size="sm"
              className={props['aria-expanded'] ? 'bg-hover text-fg' : ''}
            >
              {menu.label}
            </Button>
          )}
        />
      ))}
      {view.aboutOpen && (
        <AboutDialog
          onClose={() => {
            viewStore.setAboutOpen(false);
            onReturn();
            buttons()[menus.findIndex((menu) => menu.id === 'help')]?.focus();
          }}
        />
      )}
    </div>
  );
}
