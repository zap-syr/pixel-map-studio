/** The system menu of macOS. Its File menu comes from the same list as the menu in the window. */
import type { MenuItemConstructorOptions } from 'electron';
import { fileMenu, type FileCommandId } from '../src/lib/fileCommands.ts';

export const fileItemId = (id: FileCommandId) => `file-${id}`;

export const MAC_FILE_COMMANDS = fileMenu('mac').flatMap((entry) => (entry.type === 'command' ? [entry.id] : []));

export function macMenu(run: (id: FileCommandId) => void): MenuItemConstructorOptions[] {
  const file: MenuItemConstructorOptions[] = fileMenu('mac').map((entry) =>
    entry.type === 'separator'
      ? { type: 'separator' }
      : {
          id: fileItemId(entry.id),
          label: entry.label,
          accelerator: entry.shortcut?.replace('Ctrl', 'CmdOrCtrl'),
          click: () => run(entry.id),
        },
  );
  return [{ role: 'appMenu' }, { label: 'File', submenu: file }, { role: 'editMenu' }, { role: 'windowMenu' }];
}
