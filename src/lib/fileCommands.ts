/**
 * The commands of the File menu: one list for the menu, the keyboard and the system menu of the desktop app on
 * macOS.
 */
import { matchesModShortcut, type ShortcutKeyEvent } from './shortcuts';

export type FileCommandId = 'new' | 'open' | 'addFromFile' | 'save' | 'saveAs' | 'exportPdf' | 'exit';

/** The browser, or the desktop app by its system (every system but macOS behaves like Windows). */
export type FilePlatform = 'web' | 'windows' | 'mac';

export type FileMenuEntry =
  /** `shortcut` is "Ctrl+<letter>" or "Ctrl+Shift+<letter>" (Cmd on macOS), or one the system handles itself. */
  | { type: 'command'; id: FileCommandId; label: string; shortcut?: string }
  | { type: 'separator'; id: string };

/** `saveAs`: files can be written, so there is "Save as"; a browser that only downloads has none. */
export function fileMenu(platform: FilePlatform, saveAs = platform !== 'web'): FileMenuEntry[] {
  const desktop = platform !== 'web';
  return [
    // A browser keeps Ctrl+N for itself
    { type: 'command', id: 'new', label: 'New project', ...(desktop && { shortcut: 'Ctrl+N' }) },
    { type: 'command', id: 'open', label: 'Open...', shortcut: 'Ctrl+O' },
    { type: 'command', id: 'addFromFile', label: 'Add from file...' },
    { type: 'separator', id: 'before-save' },
    { type: 'command', id: 'save', label: 'Save', shortcut: 'Ctrl+S' },
    ...(saveAs ? [{ type: 'command', id: 'saveAs', label: 'Save as...', shortcut: 'Ctrl+Shift+S' } as const] : []),
    { type: 'separator', id: 'before-export' },
    { type: 'command', id: 'exportPdf', label: 'Export PDF...' },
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
    if (entry.type !== 'command' || !entry.shortcut?.startsWith('Ctrl+')) continue;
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
  let last: { id: FileCommandId; at: number; from: 'key' | 'menu' } | null = null;
  return (id: FileCommandId, from: 'key' | 'menu', now: number): boolean => {
    const twin = last !== null && last.id === id && last.from !== from && now - last.at < SAME_PRESS_MS;
    last = twin ? null : { id, at: now, from };
    return !twin;
  };
}
