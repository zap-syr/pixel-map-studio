/** The system menu of macOS. Its menus come from the same lists as the menu bar in the window. */
import type { MenuItemConstructorOptions } from 'electron';
import { appMenus, editMenu, isHistoryCommand, type CommandId, type EditCommandId } from '../src/lib/appCommands.ts';
import { APP_INFO } from '../src/lib/appInfo.ts';
import { clearRecentLabel, NO_RECENT_LABEL, SETTINGS_ENTRY, type MenuListEntry } from '../src/lib/fileCommands.ts';
import type { EditMenuState, MenuState, RecentFile } from '../src/types/desktop.ts';
import { worksWithoutWindow } from './commandQueue.ts';
import { macLabels } from './recentList.ts';

export const menuItemId = (id: CommandId) => `menu-${id}`;

/** What the menu shows besides its labels. `page` is null until the page of the window has said it. */
export interface MacMenuState {
  hasWindow: boolean;
  fullScreen: boolean;
  /** A file or message dialog of the system is open. */
  systemDialog: boolean;
  page: MenuState | null;
  recent: readonly RecentFile[];
}

const EDIT_FLAGS = [
  'text', 'typed', 'undo', 'redo', 'duplicate', 'delete', 'selectAll', 'canvas', 'output', 'chain', 'circuit',
] as const;

function parseEditState(value: unknown): EditMenuState {
  const edit = value as Partial<EditMenuState> | null | undefined;
  return Object.fromEntries(EDIT_FLAGS.map((flag) => [flag, edit?.[flag] === true])) as EditMenuState;
}

export interface MacMenuHandlers {
  /** A command for the page. */
  run: (id: CommandId) => void;
  toggleFullScreen: () => void;
  openLink: (url: string) => void;
  /** An entry of the recent files, by its id. */
  openRecent: (id: string) => void;
  clearRecent: () => void;
}

/** What the page sent, or null when it is not a state. */
export function parseMenuState(value: unknown): MenuState | null {
  const state = value as Partial<MenuState> | null;
  if (state?.density !== 'comfortable' && state?.density !== 'compact') return null;
  const { density, zoomable, zoomIn, zoomOut, shortcuts } = state;
  return {
    density,
    zoomable: zoomable === true,
    zoomIn: zoomIn === true,
    zoomOut: zoomOut === true,
    shortcuts: shortcuts === true,
    edit: parseEditState(state.edit),
  };
}

/** Ours are written "Ctrl+..."; "Cmd" beside it stands for the real Control key. */
export function accelerator(shortcut: string): string {
  if (shortcut === 'Ctrl+Cmd+F') return 'Control+Command+F';
  return shortcut.replace(/\+\+$/, '+Plus').replace('Ctrl', 'CmdOrCtrl');
}

function isEnabled(id: CommandId, { hasWindow, page }: MacMenuState): boolean {
  if (id === 'releaseNotes' || id === 'reportProblem') return true;
  // With no window New and Open make one
  if (!hasWindow) return worksWithoutWindow(id);
  if (id === 'zoomIn') return page?.zoomIn ?? false;
  if (id === 'zoomOut') return page?.zoomOut ?? false;
  if (id === 'fit' || id === 'actualSize') return page?.zoomable ?? false;
  if (id === 'shortcuts') return page?.shortcuts ?? false;
  return true;
}

/**
 * Our own list, not the role of the system, so it is the same on both systems. A system menu has one tone and no
 * tooltip: a missing file looks like any other, and choosing it says so.
 */
function recentSubmenu(
  { recent }: MacMenuState,
  { openRecent, clearRecent }: MacMenuHandlers,
): MenuItemConstructorOptions[] {
  const labels = macLabels(recent);
  const files: MenuItemConstructorOptions[] = recent.map((file, index) => ({
    label: labels[index],
    ...(file.current
      ? { type: 'checkbox' as const, checked: true, enabled: false }
      : { click: () => openRecent(file.id) }),
  }));
  return [
    ...(files.length > 0 ? files : [{ label: NO_RECENT_LABEL, enabled: false }]),
    { type: 'separator' },
    { label: clearRecentLabel(true), enabled: recent.length > 0, click: clearRecent },
  ];
}

function item(
  entry: Extract<MenuListEntry<CommandId>, { type: 'command' }>,
  state: MacMenuState,
  handlers: MacMenuHandlers,
): MenuItemConstructorOptions {
  const { run, toggleFullScreen, openLink } = handlers;
  const { id, label, shortcut, url } = entry;
  if (id === 'openRecent') return { id: menuItemId(id), label, submenu: recentSubmenu(state, handlers) };
  const common: MenuItemConstructorOptions = {
    id: menuItemId(id),
    label,
    ...(shortcut && { accelerator: accelerator(shortcut) }),
    enabled: isEnabled(id, state),
  };
  // Acts on the window as the red button does, so it asks about unsaved changes
  if (id === 'closeWindow') return { ...common, role: 'close' };
  if (id === 'fullScreen') {
    // Not the role: its label would not follow the state
    return { ...common, label: state.fullScreen ? 'Exit Full Screen' : label, click: toggleFullScreen };
  }
  if (url) return { ...common, click: () => openLink(url) };
  if (id === 'densityComfortable' || id === 'densityCompact') {
    const chosen = id === 'densityCompact' ? 'compact' : 'comfortable';
    // A radio item stays checked when it is chosen again
    return { ...common, type: 'radio', checked: state.page?.density === chosen, click: () => run(id) };
  }
  return { ...common, click: () => run(id) };
}

/**
 * An item of Edit. In a text field and in a dialog of the system it is the item of the system (a role), which acts
 * on what has the focus there and brings the keys of macOS with it; elsewhere it is a command for the page. Copy
 * is always the role, so that selected text of the page can be copied; Undo and Redo are one in a field only after
 * something was typed into it.
 */
function editItem(
  entry: Extract<MenuListEntry<EditCommandId>, { type: 'command' }>,
  { hasWindow, systemDialog, page }: MacMenuState,
  { run }: MacMenuHandlers,
): MenuItemConstructorOptions {
  const { id, label, shortcut } = entry;
  const common: MenuItemConstructorOptions = { id: menuItemId(id), label };
  const text = page?.edit.text === true && (!isHistoryCommand(id) || page.edit.typed);
  if (id === 'copy' || (id !== 'duplicate' && (systemDialog || text))) return { ...common, role: id };
  // Cut and Paste are for text only
  const enabled = hasWindow && !systemDialog && id !== 'cut' && id !== 'paste' && page?.edit[id] === true;
  return { ...common, ...(shortcut && { accelerator: accelerator(shortcut) }), enabled, click: () => run(id) };
}

export function macMenu(state: MacMenuState, handlers: MacMenuHandlers): MenuItemConstructorOptions[] {
  const [file, , view, help] = appMenus('mac').map((menu) => ({
    label: menu.label,
    submenu: menu.entries.map((entry) =>
      entry.type === 'separator' ? ({ type: 'separator' } as const) : item(entry, state, handlers),
    ),
  }));
  // Written out: the `appMenu` role has no place for Settings
  const appMenu: MenuItemConstructorOptions = {
    label: APP_INFO.name,
    submenu: [
      { role: 'about' },
      { type: 'separator' },
      item(SETTINGS_ENTRY, state, handlers),
      { type: 'separator' },
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' },
      { role: 'quit' },
    ],
  };
  return [
    appMenu,
    file!,
    // Not the role: macOS still adds Dictation and Emoji to a menu of this name
    {
      label: 'Edit',
      submenu: editMenu('mac', state.page?.edit).map((entry) =>
        entry.type === 'separator' ? ({ type: 'separator' } as const) : editItem(entry, state, handlers),
      ),
    },
    view!,
    { role: 'windowMenu' },
    // The role gives it the search field of the system
    { ...help!, role: 'help' },
  ];
}
