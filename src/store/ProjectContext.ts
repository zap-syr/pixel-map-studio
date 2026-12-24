import { createContext } from 'react';
import type { AutosaveWarningText } from '../lib/autosave';
import type { Deletion } from '../lib/deletion';
import type { DocumentRef } from '../types/desktop';
import type { ProjectData } from '../types/project';

export interface ProjectContextValue {
  projectName: string;
  /** Grows with every replaceProject: view state tied to the old project (canvas zoom) must not carry over. */
  projectEpoch: number;
  /** What the last autosave could not store (for example a full quota); null while autosave works. */
  autosaveWarning: AutosaveWarningText | null;
  /** The deletion that can still be undone. */
  lastDeletion: Deletion | null;
  undoDeletion: (id: number) => void;
  dismissDeletion: (id: number) => void;
  setProjectName: (name: string) => void;
  /** Snapshot of the project for saving. */
  getProjectData: () => ProjectData;
  /** Content key of what the last saved, opened or new file holds (see lib/projectChanges.ts). */
  savedKey: string | null;
  /** The project differs from that. */
  unsaved: boolean;
  /** The file Save writes to (desktop only). */
  file: DocumentRef | undefined;
  /** `file` was restored from the autosave and has not answered yet: `savedKey` is not proven. */
  unchecked: boolean;
  /** A file with this snapshot was written; on the desktop it is `file`. */
  markSaved: (saved: ProjectData, file?: DocumentRef) => void;
  /** Marks the project unsaved if its file no longer holds what it is based on, or cannot be read. */
  checkFile: (file: DocumentRef) => void;
  /** Replaces the whole project with an imported one, or a new one. */
  replaceProject: (project: ProjectData, file?: DocumentRef) => void;
  /** Adds an imported project to the current one; conflicting ids are regenerated. */
  addProject: (project: ProjectData) => void;
}

export const ProjectContext = createContext<ProjectContextValue | null>(null);
