/** The bridge the Electron preload puts on `window`. The browser version has none. */

export type SaveResult =
  | { status: 'saved'; fileName: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export type BatchStartResult =
  | { status: 'ready'; batchId: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export interface DesktopBridge {
  /** `process.platform` of the desktop app. */
  platform: string;
  /** Asks for a place with the native save dialog and writes the file there. */
  saveFile: (fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** Asks for one folder for several files, and about the ones it already has. */
  beginBatch: (fileNames: string[]) => Promise<BatchStartResult>;
  /** Writes one of the announced files into the chosen folder. */
  writeBatchFile: (batchId: string, fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** The window is about to close: `handler` stores what is still pending. */
  onFlush: (handler: () => Promise<void>) => void;
}
