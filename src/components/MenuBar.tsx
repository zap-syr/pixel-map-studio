/**
 * The menus of the window: File, View and Help, as a menu bar of Windows behaves. The desktop app on macOS has them
 * in the system menu instead. File comes with its items from FileMenu, the others are run from here.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowUpRight, Check } from 'lucide-react';
import { appMenus, matchViewShortcut, type AppMenu, type MenuName } from '../lib/appCommands';
import { openDialogs } from '../lib/dialogStack';
import { menuBarTarget } from '../lib/menuBarKeys';
import { getMenuPlatform } from '../lib/platform';
import { runViewCommand, runViewCommandFrom, type ViewOrHelpId } from '../store/viewCommands';
import { useViewState, viewStore, type ViewState } from '../store/viewStore';
import AboutDialog from './AboutDialog';
import Button from './ui/Button';
import Menu, { type MenuEntry } from './ui/Menu';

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

  const items = (menu: AppMenu): MenuEntry[] => {
    if (menu.id === 'file') return fileItems;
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
