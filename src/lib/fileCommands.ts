/**
 * The commands of the File menu: one list for the menu, the keyboard and the system menu of the desktop app on
 * macOS.
 */
import { matchesModShortcut, type ShortcutKeyEvent } from './shortcuts';

export type FileCommandId =
  | 'new'
  | 'open'
  /** The list of recent files, not a command of its own. */
  | 'openRecent'
  | 'addFromFile'
  | 'closeWindow'
  | 'save'
  | 'saveAs'
  | 'exportPdf'
  | 'settings'
  | 'exit';

/** The browser, or the desktop app by its system (every system but macOS behaves like Windows). */
export type FilePlatform = 'web' | 'windows' | 'mac';

export type MenuListEntry<Id extends string> =
  | {
      type: 'command';
      id: Id;
      label: string;
      /** "Ctrl+<key>" or "Ctrl+Shift+<letter>" (Cmd on macOS), a plain key, or one the system handles itself. */
      shortcut?: string;
      /** One of a choice, or on and off: shown with a check mark. */
      kind?: 'radio' | 'checkbox';
      /** A page that opens in the browser. */
      url?: string;
      /** The system menu does it by itself, so the page must leave its key alone. */
      system?: true;
    }
  | { type: 'separator'; id: string };

export type FileMenuEntry = MenuListEntry<FileCommandId>;

/** What the list of recent files says besides the files. */
export const NO_RECENT_LABEL = 'No recent files';
export const clearRecentLabel = (mac: boolean): string => (mac ? 'Clear Menu' : 'Clear recent files');

/** In File, but in the menu of the app on macOS. */
export const SETTINGS_ENTRY = { type: 'command', id: 'settings', label: 'Settings...', shortcut: 'Ctrl+,' } as const;

/** `saveAs`: files can be written, so there is "Save as"; a browser that only downloads has none. */
export function fileMenu(platform: FilePlatform, saveAs = platform !== 'web'): FileMenuEntry[] {
  const desktop = platform !== 'web';
  const mac = platform === 'mac';
  // Title-style capitals are the macOS way, sentence case that of Windows
  const label = (windows: string, macos: string) => (mac ? macos : windows);
  return [
    // A browser keeps Ctrl+N for itself
    { type: 'command', id: 'new', label: label('New project', 'New Project'), ...(desktop && { shortcut: 'Ctrl+N' }) },
    { type: 'command', id: 'open', label: 'Open...', shortcut: 'Ctrl+O' },
    // Only the desktop app knows where files are
    ...(desktop ? ([{ type: 'command', id: 'openRecent', label: label('Open recent', 'Open Recent') }] as const) : []),
    { type: 'command', id: 'addFromFile', label: label('Add from file...', 'Add from File...') },
    { type: 'separator', id: 'before-save' },
    ...(mac
      ? ([{ type: 'command', id: 'closeWindow', label: 'Close Window', shortcut: 'Ctrl+W', system: true }] as const)
      : []),
    { type: 'command', id: 'save', label: 'Save', shortcut: 'Ctrl+S' },
    ...(saveAs
      ? [{ type: 'command', id: 'saveAs', label: label('Save as...', 'Save As...'), shortcut: 'Ctrl+Shift+S' } as const]
      : []),
    { type: 'separator', id: 'before-export' },
    { type: 'command', id: 'exportPdf', label: 'Export PDF...' },
    ...(mac ? [] : ([{ type: 'separator', id: 'before-settings' }, SETTINGS_ENTRY] as const)),
    // macOS has Quit in the menu of the app
    ...(platform === 'windows'
      ? ([
          { type: 'separator', id: 'before-exit' },
          { type: 'command', id: 'exit', label: 'Exit', shortcut: 'Alt+F4' },
        ] as const)
      : []),
  ];
}

/** The command whose shortcut the key event is, null for every other key. */
export function matchFileShortcut(
  e: ShortcutKeyEvent,
  mac: boolean,
  entries: readonly FileMenuEntry[],
): FileCommandId | null {
  for (const entry of entries) {
    if (entry.type !== 'command' || entry.system || !entry.shortcut?.startsWith('Ctrl+')) continue;
    const shift = entry.shortcut.includes('Shift+');
    if (matchesModShortcut(e, entry.shortcut.slice(-1), mac, shift)) return entry.id;
  }
  return null;
}

/** How long a command from a key keeps the same command of the system menu away. */
const SAME_PRESS_MS = 500;

/**
 * On macOS one key press can reach both the page and the system menu: the command runs once, whichever comes
 * first.
 */
export function createCommandGate() {
  let last: { id: string; at: number; from: 'key' | 'menu' } | null = null;
  return (id: string, from: 'key' | 'menu', now: number): boolean => {
    const twin = last !== null && last.id === id && last.from !== from && now - last.at < SAME_PRESS_MS;
    last = twin ? null : { id, at: now, from };
    return !twin;
  };
}
