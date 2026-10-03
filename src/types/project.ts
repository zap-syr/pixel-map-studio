import type { CanvasProject } from './canvas';
import type { PatternConfig } from './pattern';

export const PROJECT_APP_ID = 'pixelmap-studio';
export const PROJECT_FILE_VERSION = 1;
/** Extension of project files (the content is JSON text). */
export const PROJECT_FILE_EXTENSION = '.pixelmap';
export const DEFAULT_PROJECT_NAME = 'Untitled project';

/** The part of the application state that is saved in a project file. */
export interface ProjectData {
  /** Project name; it gives the project file its name. */
  name: string;
  patterns: PatternConfig[];
  canvases: CanvasProject[];
  activePatternId: string;
  activeCanvasId: string;
}

/** Content of a `*.pixelmap.json` file. */
export interface ProjectFile {
  app: typeof PROJECT_APP_ID;
  version: number;
  savedAt: string;
  name: string;
  patterns: PatternConfig[];
  canvases: CanvasProject[];
  activePatternId?: string;
  activeCanvasId?: string;
}
