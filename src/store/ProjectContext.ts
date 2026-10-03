import { createContext } from 'react';
import type { ProjectData } from '../types/project';

export interface ProjectContextValue {
  projectName: string;
  setProjectName: (name: string) => void;
  /** Snapshot of the project for saving. */
  getProjectData: () => ProjectData;
  /** Replaces the whole project with an imported one. */
  replaceProject: (project: ProjectData) => void;
  /** Adds an imported project to the current one; conflicting ids are regenerated. */
  addProject: (project: ProjectData) => void;
}

export const ProjectContext = createContext<ProjectContextValue | null>(null);
