/**
 * The commands of the File menu: one list for the menu and the keyboard, and later for the system menu of the
 * desktop app.
 */
import { matchesModShortcut, type ShortcutKeyEvent } from './shortcuts';

export type FileCommandId = 'new' | 'open' | 'addFromFile' | 'save' | 'exportPdf';

export type FileMenuEntry =
  /** `shortcut` is "Ctrl+<letter>", shown as Cmd on macOS. */
  | { type: 'command'; id: FileCommandId; label: string; shortcut?: string }
  | { type: 'separator'; id: string };

export const FILE_MENU: readonly FileMenuEntry[] = [
  { type: 'command', id: 'new', label: 'New project' },
  { type: 'command', id: 'open', label: 'Open...', shortcut: 'Ctrl+O' },
  { type: 'command', id: 'addFromFile', label: 'Add from file...' },
  { type: 'separator', id: 'before-save' },
  { type: 'command', id: 'save', label: 'Save', shortcut: 'Ctrl+S' },
  { type: 'separator', id: 'before-export' },
  { type: 'command', id: 'exportPdf', label: 'Export PDF...' },
];

/** The command whose shortcut the key event is, null for every other key. */
export function matchFileShortcut(e: ShortcutKeyEvent, mac: boolean): FileCommandId | null {
  for (const entry of FILE_MENU) {
    if (entry.type === 'command' && entry.shortcut && matchesModShortcut(e, entry.shortcut.slice(-1), mac)) {
      return entry.id;
    }
  }
  return null;
}
