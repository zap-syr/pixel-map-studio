/**
 * The dialogs of the system, and bringing the window forward while one is open. On Windows, focusing or restoring
 * the window takes the keyboard from its dialog, and there is no way to hand it back: beside one the window is not
 * focused, and a minimized one stays so and only flashes. The sheets of macOS keep the keyboard.
 */
import {
  dialog,
  type BrowserWindow,
  type MessageBoxOptions,
  type MessageBoxReturnValue,
  type OpenDialogOptions,
  type OpenDialogReturnValue,
  type SaveDialogOptions,
  type SaveDialogReturnValue,
} from 'electron';

let open = 0;
let changed = () => {};

export const dialogOpen = (): boolean => open > 0;

/** `listener` hears of each dialog that opens or closes (the system menu of macOS follows it). */
export function watchDialogs(listener: () => void): void {
  changed = listener;
}

async function counted<T>(window: BrowserWindow, shown: () => Promise<T>): Promise<T> {
  open++;
  changed();
  try {
    return await shown();
  } finally {
    open--;
    changed();
    if (!window.isDestroyed()) window.flashFrame(false);
  }
}

export const messageBox = (window: BrowserWindow, options: MessageBoxOptions): Promise<MessageBoxReturnValue> =>
  counted(window, () => dialog.showMessageBox(window, options));

export const openDialog = (window: BrowserWindow, options: OpenDialogOptions): Promise<OpenDialogReturnValue> =>
  counted(window, () => dialog.showOpenDialog(window, options));

export const saveDialog = (window: BrowserWindow, options: SaveDialogOptions): Promise<SaveDialogReturnValue> =>
  counted(window, () => dialog.showSaveDialog(window, options));

/** A minimized or covered window comes up, as for a second start of the app. */
export function bringForward(window: BrowserWindow): void {
  const windows = process.platform !== 'darwin';
  if (windows && open > 0) {
    if (!window.isMinimized()) window.moveTop();
    window.flashFrame(true);
    return;
  }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}
