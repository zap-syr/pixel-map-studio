/**
 * Project files that can be written again: what the File menu needs for a project that belongs to a file. The
 * desktop app is the one implementation; without one a project is read with the file input of the page and saved
 * as a download.
 */
import type { OpenResult, SaveProjectRequest, SaveProjectResult } from '../types/desktop';
import { getDesktop } from './platform';

export interface ProjectFiles {
  /** Lets the user choose a file and reads it. */
  open: () => Promise<OpenResult>;
  /** Reads a dropped file; `none` when it cannot be written back to. */
  openDropped: (file: File) => Promise<OpenResult>;
  /** Reads the file of the project again. */
  read: (id: string) => Promise<OpenResult>;
  /**
   * Writes the file of the project, or asks for one. A file changed or gone since it was last seen is asked about
   * here; `saved` means that it was written.
   */
  save: (request: SaveProjectRequest) => Promise<SaveProjectResult>;
}

export function getProjectFiles(): ProjectFiles | undefined {
  const desktop = getDesktop();
  return (
    desktop && {
      open: desktop.openProject,
      openDropped: desktop.openDroppedProject,
      read: desktop.readProject,
      save: desktop.saveProject,
    }
  );
}
