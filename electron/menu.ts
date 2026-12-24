/** The system menu of macOS. Its menus come from the same lists as the menu bar in the window. */
import type { MenuItemConstructorOptions } from 'electron';
import { appMenus, type CommandId } from '../src/lib/appCommands.ts';
import type { MenuListEntry } from '../src/lib/fileCommands.ts';
import type { MenuState } from '../src/types/desktop.ts';
import { worksWithoutWindow } from './commandQueue.ts';

export const menuItemId = (id: CommandId) => `menu-${id}`;

/** What the menu shows besides its labels. `page` is null until the page of the window has said it. */
export interface MacMenuState {
  hasWindow: boolean;
  fullScreen: boolean;
  page: MenuState | null;
}

export interface MacMenuHandlers {
  /** A command for the page. */
  run: (id: CommandId) => void;
  toggleFullScreen: () => void;
  openLink: (url: string) => void;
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

function item(
  entry: Extract<MenuListEntry<CommandId>, { type: 'command' }>,
  state: MacMenuState,
  { run, toggleFullScreen, openLink }: MacMenuHandlers,
): MenuItemConstructorOptions {
  const { id, label, shortcut, url } = entry;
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

export function macMenu(state: MacMenuState, handlers: MacMenuHandlers): MenuItemConstructorOptions[] {
  const [file, view, help] = appMenus('mac').map((menu) => ({
    label: menu.label,
    submenu: menu.entries.map((entry) =>
      entry.type === 'separator' ? ({ type: 'separator' } as const) : item(entry, state, handlers),
    ),
  }));
  return [
    { role: 'appMenu' },
    file!,
    { role: 'editMenu' },
    view!,
    { role: 'windowMenu' },
    // The role gives it the search field of the system
    { ...help!, role: 'help' },
  ];
}
