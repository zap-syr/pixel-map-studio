/**
 * The dialogs of the system, and bringing the window forward while one is open. On Windows, focusing the window
 * takes the keyboard from its dialog, and there is no way to hand it back: a question is closed and put again, and
 * beside a file dialog, which cannot be closed, the window is not focused at all. The sheets of macOS keep it.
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

/** Closes each open question, so that it is put again. */
const questions = new Set<() => void>();
let fileDialogs = 0;

export async function messageBox(window: BrowserWindow, options: MessageBoxOptions): Promise<MessageBoxReturnValue> {
  for (;;) {
    const again = new AbortController();
    const putAgain = () => again.abort();
    questions.add(putAgain);
    try {
      const signal = options.signal ? AbortSignal.any([options.signal, again.signal]) : again.signal;
      const result = await dialog.showMessageBox(window, { ...options, signal });
      // Closed from outside is an answer only to the one who asked
      if (!again.signal.aborted || options.signal?.aborted) return result;
    } finally {
      questions.delete(putAgain);
    }
  }
}

async function counted<T>(window: BrowserWindow, shown: () => Promise<T>): Promise<T> {
  fileDialogs++;
  try {
    return await shown();
  } finally {
    fileDialogs--;
    if (!window.isDestroyed()) window.flashFrame(false);
  }
}

export const openDialog = (window: BrowserWindow, options: OpenDialogOptions): Promise<OpenDialogReturnValue> =>
  counted(window, () => dialog.showOpenDialog(window, options));

export const saveDialog = (window: BrowserWindow, options: SaveDialogOptions): Promise<SaveDialogReturnValue> =>
  counted(window, () => dialog.showSaveDialog(window, options));

/** A minimized or covered window comes up, as for a second start of the app. */
export function bringForward(window: BrowserWindow): void {
  const windows = process.platform !== 'darwin';
  if (windows && fileDialogs > 0 && !window.isMinimized()) {
    window.moveTop();
    window.flashFrame(true);
    return;
  }
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (windows) for (const putAgain of [...questions]) putAgain();
}
