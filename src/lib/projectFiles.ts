/**
 * Project files that can be written again: what the File menu needs for a project that belongs to a file. The
 * desktop app and a browser with the File System Access API have them; without either a project is read with the
 * file input of the page and saved as a download.
 */
import type { DesktopBridge, OpenResult, SaveProjectRequest, SaveProjectResult } from '../types/desktop';
import { createBrowserFiles, findPickers } from './browserFiles';
import { getDesktop } from './platform';

/** A question about the file of the project, before something else happens to it. */
export type FileQuestion =
  | { kind: 'changed'; name: string }
  | { kind: 'missing'; name: string }
  | { kind: 'unwritable'; name: string; problem: string }
  | { kind: 'unreadable'; name: string }
  /** `count` pictures of the project are missing and would not be in the file. */
  | { kind: 'incomplete'; name: string; count: number };

export type FileAnswer = 'overwrite' | 'saveAs' | 'cancel';

export interface FileSaveRequest extends Omit<SaveProjectRequest, 'data'> {
  /**
   * Serializes the project; called only when it is about to be written, and before a save dialog of the browser,
   * which empties the chosen file. Throws when the project is too large.
   */
  data: () => Uint8Array<ArrayBuffer>;
  /** Puts a question to the user (the desktop app asks with dialogs of the system instead). */
  ask: (question: FileQuestion) => Promise<FileAnswer>;
}

/**
 * `refused` is a cancel that needs a word (permission not given); `unavailable` says that the browser does not
 * let files be written after all.
 */
export type FileSaveResult = SaveProjectResult | { status: 'refused'; message: string } | { status: 'unavailable' };

export interface ProjectFiles {
  /** Lets the user choose a file and reads it. */
  open: () => Promise<OpenResult | { status: 'unavailable' }>;
  /** Reads a dropped file; `none` when it cannot be written back to. */
  openDropped: (file: File, item?: DataTransferItem) => Promise<OpenResult>;
  /** Reads the file of the project again. */
  read: (id: string) => Promise<OpenResult>;
  /**
   * Writes the file of the project, or asks for one. A file changed or gone since it was last seen is asked about;
   * `saved` means that it was written.
   */
  save: (request: FileSaveRequest) => Promise<FileSaveResult>;
}

const desktopFiles = (desktop: DesktopBridge): ProjectFiles => ({
  open: desktop.openProject,
  // Only the file: a DataTransferItem cannot cross the context bridge
  openDropped: (file) => desktop.openDroppedProject(file),
  read: desktop.readProject,
  save: async ({ id, revision, suggestedName, saveAs, data }) =>
    desktop.saveProject({ id, revision, suggestedName, saveAs, data: data() }),
});

/** One per page: it holds the file handles. */
let browser: ReturnType<typeof createBrowserFiles> | undefined;

export function getProjectFiles(): ProjectFiles | undefined {
  const desktop = getDesktop();
  if (desktop) return desktopFiles(desktop);
  if (typeof window === 'undefined') return undefined;
  if (!browser) {
    const pickers = findPickers(window);
    if (!pickers) return undefined;
    browser = createBrowserFiles({ pickers, isActive: () => navigator.userActivation?.isActive ?? true });
  }
  return browser.isBlocked() ? undefined : browser;
}
