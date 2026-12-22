import { createContext } from 'react';
import type { ProjectData } from '../types/project';

export interface ProjectContextValue {
  projectName: string;
  /** Grows with every replaceProject: view state tied to the old project (canvas zoom) must not carry over. */
  projectEpoch: number;
  /** Why the last autosave to localStorage failed (for example a full quota); null while autosave works. */
  autosaveWarning: string | null;
  setProjectName: (name: string) => void;
  /** Snapshot of the project for saving. */
  getProjectData: () => ProjectData;
  /** Replaces the whole project with an imported one. */
  replaceProject: (project: ProjectData) => void;
  /** Adds an imported project to the current one; conflicting ids are regenerated. */
  addProject: (project: ProjectData) => void;
}

export const ProjectContext = createContext<ProjectContextValue | null>(null);
