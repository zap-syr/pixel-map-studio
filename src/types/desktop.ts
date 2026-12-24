/** The bridge the Electron preload puts on `window`. The browser version has none. */
import type { FileCommandId } from '../lib/fileCommands';

export type SaveResult =
  | { status: 'saved'; fileName: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

export type BatchStartResult =
  | { status: 'ready'; batchId: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** The file a project belongs to: an id the main process knows the path of, and the name to show. */
export interface DocumentRef {
  id: string;
  name: string;
  /**
   * Hash of the file content the project on screen is based on. Save compares the disk with this, not with what was
   * read last, so a project restored from an older autosave cannot overwrite a newer file unasked.
   */
  revision: string;
  /** The file was damaged and repaired on opening: the first Save asks for a place. */
  repaired?: boolean;
}

/** A project file that was read; `none` when there was nothing to read or the user cancelled. */
export type OpenResult =
  | { status: 'opened'; id: string; fileName: string; data: Uint8Array; revision: string }
  | { status: 'none' }
  | { status: 'error'; message: string };

export interface SaveProjectRequest {
  /** The file of the project, null when it has none. */
  id: string | null;
  /** `revision` of that file, see DocumentRef. */
  revision: string | null;
  suggestedName: string;
  data: Uint8Array;
  /** Always ask for a place. */
  saveAs: boolean;
}

export type SaveProjectResult =
  | { status: 'saved'; id: string; fileName: string; revision: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** The steps of closing the window; only one runs at a time. */
export interface ClosingHandlers {
  /** Commits what is still being typed and says whether there is anything to lose. */
  check: () => Promise<{ unsaved: boolean; name: string; lost?: boolean }>;
  /** Saves the project; false when it was cancelled or failed. */
  save: () => Promise<boolean>;
  /**
   * Puts the project back to its file, or to a new one, and stores that for the next start. False when it did not,
   * because the file became unreadable after the question; the window then stays.
   */
  discard: () => Promise<boolean>;
}

export interface DesktopBridge {
  /** `process.platform` of the desktop app. */
  platform: string;
  /** Asks for a place with the native save dialog and writes the file there. */
  saveFile: (fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** Asks for one folder for several files, and about the ones it already has. */
  beginBatch: (fileNames: string[]) => Promise<BatchStartResult>;
  /** Writes one of the announced files into the chosen folder. */
  writeBatchFile: (batchId: string, fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** Chooses a project file with the native dialog and reads it. */
  openProject: () => Promise<OpenResult>;
  /** Reads a dropped file; `none` when it is not a project file on a disk. */
  openDroppedProject: (file: File) => Promise<OpenResult>;
  /** Reads the file of the project again. */
  readProject: (id: string) => Promise<OpenResult>;
  saveProject: (request: SaveProjectRequest) => Promise<SaveProjectResult>;
  /** The file the system asked to open, when there is one waiting. */
  takeExternalProject: () => Promise<OpenResult>;
  /** `handler` is called now and whenever the system asks to open a file. */
  onExternalProject: (handler: (() => void) | null) => void;
  onClosing: (handlers: ClosingHandlers | null) => void;
  /** As the close button of the window does. */
  closeWindow: () => void;
  /** Commands chosen in the system menu (macOS). */
  onCommand: (handler: ((id: FileCommandId) => void) | null) => void;
  /** The window is about to close: `handler` stores what is still pending. */
  onFlush: (handler: () => Promise<void>) => void;
}
