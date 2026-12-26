/** The bridge the Electron preload puts on `window`. The browser version has none. */
import type { CommandId, EditCommandId } from '../lib/appCommands';
import type { Density } from './app';

/** What the system menu of macOS shows of the page. */
export interface MenuState {
  density: Density;
  /** There is something to zoom, and the zoom is not at its limit. */
  zoomable: boolean;
  zoomIn: boolean;
  zoomOut: boolean;
  /** The view on screen has a list of shortcuts. */
  shortcuts: boolean;
  edit: EditMenuState;
}

/** What the system menu of macOS shows in Edit. */
export type EditMenuState = Record<Exclude<EditCommandId, 'cut' | 'copy' | 'paste'>, boolean> & {
  /** Something was typed into the focused field: only then are undo and redo its own. */
  typed: boolean;
  /** A text field has the focus: Edit then acts on its text, as any Mac app does. */
  text: boolean;
  /** "Delete" takes screens off a canvas. */
  canvas: boolean;
  /** "Delete" takes slices out of an output. */
  output: boolean;
  /** "Delete" takes a chain or a circuit off a screen. */
  chain: boolean;
  circuit: boolean;
};

export type SaveResult =
  | { status: 'saved'; fileName: string }
  | { status: 'cancelled' }
  | { status: 'error'; message: string };

/** `count` files of a batch are already in the chosen folder; `files` names the first of them. */
export interface ReplaceQuestion {
  files: string[];
  count: number;
}

export type BatchStartResult =
  | { status: 'ready'; batchId: string }
  /** Nothing is written until the answer is given with `token`, see `answerBatch`. */
  | ({ status: 'ask'; token: string } & ReplaceQuestion)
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
  /**
   * The first Save asks for a place: the file was damaged and repaired on opening, or the project was restored
   * from an autosave older than the file the app was on last.
   */
  repaired?: boolean;
}

/** A project file that was read; `none` when there was nothing to read or the user cancelled. */
export type OpenResult =
  | { status: 'opened'; id: string; fileName: string; data: Uint8Array; revision: string }
  | { status: 'none' }
  | { status: 'error'; message: string }
  /** A recent file that is not where it was; `recent` names its entry of the list. */
  | { status: 'missing'; recent: string; fileName: string; folder: string };

/** One entry of the list of recent files, as the menu shows it. */
export interface RecentFile {
  /** Names the entry: the page asks for this, and the main process knows the file. */
  id: string;
  name: string;
  /** What tells it from another file of the same name. */
  folder?: string;
  /** To be shown only. */
  path: string;
  missing: boolean;
  /** The file of the project on screen. */
  current: boolean;
}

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

/** A question about the file of the project, before something else happens to it. */
export type FileQuestion =
  | { kind: 'changed'; name: string }
  | { kind: 'missing'; name: string }
  | { kind: 'unwritable'; name: string; problem: string }
  | { kind: 'unreadable'; name: string }
  /** `count` pictures of the project are missing and would not be in the file. */
  | { kind: 'incomplete'; name: string; count: number };

export type FileAnswer = 'overwrite' | 'saveAs' | 'cancel';

/** What the desktop app says to Save: the result, or a question that has to be answered first (`answerSave`). */
export type DesktopSaveResult = SaveProjectResult | { status: 'ask'; token: string; question: FileQuestion };

export type CloseAnswer = 'save' | 'discard' | 'cancel';

/** The steps of closing the window; only one runs at a time. */
export interface ClosingHandlers {
  /** Commits what is still being typed and says whether there is anything to lose. */
  check: () => Promise<{ unsaved: boolean }>;
  /** Asks about the changes that `check` found. */
  ask: () => Promise<CloseAnswer>;
  /** Saves the project; false when it was cancelled or failed. */
  save: () => Promise<boolean>;
  /**
   * Puts the project back to its file, or to a new one, and stores that for the next start. Where the file cannot be
   * read although the question did not say so, the autosave is left as it is.
   */
  discard: () => Promise<void>;
}

/** The folders the settings name for the file dialogs; null for the one used last. */
export type FolderKind = 'project' | 'export';
export type Folders = Record<FolderKind, string | null>;
/** The folders as the settings show them: `gone` names those that are set and cannot be reached now. */
export type FoldersState = Folders & { gone: FolderKind[] };

/** `reset` forgets both, `restore` brings back what the last reset forgot. */
export type FolderRequest =
  | { action: 'get' | 'reset' | 'restore' }
  | { action: 'choose' | 'clear'; kind: FolderKind };

export interface DesktopBridge {
  /** Reads or changes the folders of the settings; the answer is what they are then. */
  folders: (request: FolderRequest) => Promise<FoldersState>;
  /** `process.platform` of the desktop app. */
  platform: string;
  /** Asks for a place with the native save dialog and writes the file there. */
  saveFile: (fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** Asks for one folder for several files; `ask` when it already has some of them. */
  beginBatch: (fileNames: string[]) => Promise<BatchStartResult>;
  /** The answer to that question; `ask` again when the folder got more of the files meanwhile. */
  answerBatch: (token: string, replace: boolean) => Promise<BatchStartResult>;
  /** Writes one of the announced files into the chosen folder. */
  writeBatchFile: (batchId: string, fileName: string, data: Uint8Array) => Promise<SaveResult>;
  /** Chooses a project file with the native dialog and reads it. */
  openProject: () => Promise<OpenResult>;
  /** Reads a dropped file; `none` when it is not a project file on a disk. */
  openDroppedProject: (file: File) => Promise<OpenResult>;
  /** Reads the file of the project again. */
  readProject: (id: string) => Promise<OpenResult>;
  saveProject: (request: SaveProjectRequest) => Promise<DesktopSaveResult>;
  /** The answer to the question of a save; only an `overwrite` of exactly what was asked about writes. */
  answerSave: (token: string, answer: FileAnswer) => Promise<DesktopSaveResult>;
  /** The file the system asked to open, when there is one waiting. */
  takeExternalProject: () => Promise<OpenResult>;
  /** `handler` is called now and whenever the system asks to open a file; `name` names that file where known. */
  onExternalProject: (handler: ((name?: string) => void) | null) => void;
  /** `handler` is called with the recent files now and whenever they change. */
  onRecentFiles: (handler: ((files: RecentFile[]) => void) | null) => void;
  /** Looks again whether the files are there; what changes comes to that handler. */
  checkRecentFiles: () => void;
  openRecentFile: (id: string) => Promise<OpenResult>;
  removeRecentFile: (id: string) => void;
  /** Empties the list, and those of the system. */
  clearRecentFiles: () => void;
  onClosing: (handlers: ClosingHandlers | null) => void;
  /** As the close button of the window does. */
  closeWindow: () => void;
  /** Commands chosen in the system menu (macOS). */
  onCommand: (handler: ((id: CommandId) => void) | null) => void;
  /** macOS: what the system menu has to know to check and enable its items. */
  showMenuState: (state: MenuState) => void;
  /** Pastes into the focused field; a page may not do that by itself. */
  paste: () => void;
  toggleFullScreen: () => void;
  /** Whether the project differs from its file, and which file that is: macOS shows both on the window. */
  showDocumentState: (unsaved: boolean, fileId: string | null) => void;
  /**
   * The id of the file of the project as last noted by `bindDocument`, null for none; null altogether where nothing
   * was noted. It is kept apart from the autosave, which can be older after the app was killed.
   */
  boundDocument: () => { id: string | null } | null;
  /** The project on screen was replaced or saved: this is its file now. */
  bindDocument: (fileId: string | null) => void;
  /** The autosave was written: Chromium is to put it on disk soon, not when it sees fit. */
  autosaved: () => void;
  /** `handler` is called now and whenever the window enters or leaves full screen. */
  onFullScreen: (handler: (fullScreen: boolean) => void) => void;
  /** The window is about to close: `handler` stores what is still pending. */
  onFlush: (handler: () => Promise<void>) => void;
}
