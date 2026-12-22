import type { CanvasProject } from './canvas';
import type { PatternConfig } from './pattern';
import type { ScreenGroup, ScreenOrderEntry } from './screenGroup';

export const PROJECT_APP_ID = 'pixelmap-studio';
export const PROJECT_FILE_VERSION = 1;
/** Extension of project files (the content is JSON text). */
export const PROJECT_FILE_EXTENSION = '.pixelmap';
export const DEFAULT_PROJECT_NAME = 'Untitled project';

/** The part of the application state that is saved in a project file. */
export interface ProjectData {
  /** Project name; it gives the project file its name. */
  name: string;
  /** Screens, in the order of the screens list. */
  patterns: PatternConfig[];
  /** Groups of the screens list. */
  screenGroups: ScreenGroup[];
  /** Top-level rows of the screens list (screens that are in no group, and groups). */
  screenOrder: ScreenOrderEntry[];
  canvases: CanvasProject[];
  activePatternId: string;
  activeCanvasId: string;
}

/**
 * Content of a `*.pixelmap` file. `screenGroups` and `screenOrder` are absent in files saved before
 * screen groups existed (the format stays version 1: older files simply load without groups).
 */
export interface ProjectFile {
  app: typeof PROJECT_APP_ID;
  version: number;
  savedAt: string;
  name: string;
  patterns: PatternConfig[];
  screenGroups?: ScreenGroup[];
  screenOrder?: ScreenOrderEntry[];
  canvases: CanvasProject[];
  activePatternId?: string;
  activeCanvasId?: string;
}
