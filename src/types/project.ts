import type { CablingSetup } from './cabling';
import type { CanvasProject } from './canvas';
import type { CustomPage, ProjectCover } from './customPage';
import type { OutputMap } from './outputMap';
import type { PatternConfig } from './pattern';
import type { ScreenGroup, ScreenOrderEntry } from './screenGroup';
import type { SurfaceConfig } from './surface';

export const PROJECT_APP_ID = 'screenmap-studio';
/** The newest file version: it is the one read, and written for what an older app would drop. */
export const PROJECT_FILE_VERSION = 2;
/** The version of a file without anything of that kind; 1.1.0 reads this one only. */
export const BASE_FILE_VERSION = 1;
/** Extension of project files (the content is JSON text). */
export const PROJECT_FILE_EXTENSION = '.smstudio';
/** App id and extension of files saved under the former name of the app: they are read, never written. */
export const LEGACY_APP_ID = 'pixelmap-studio';
export const LEGACY_FILE_EXTENSION = '.pixelmap';
export const DEFAULT_PROJECT_NAME = 'Untitled project';
/** The pictures of the cover and the custom pages are inside the file; a longer text would not fit a string. */
export const MAX_PROJECT_BYTES = 500 * 1024 * 1024;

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
  /** Projection surfaces; empty for a file without them. */
  surfaces: SurfaceConfig[];
  activeSurfaceId: string;
  /** Output maps; empty until one is made. */
  outputMaps: OutputMap[];
  activeOutputMapId: string;
  /** Signal and power wiring of the screens. */
  cabling: CablingSetup;
  /** Cover of the PDF. */
  cover: ProjectCover;
  /** Own pages of the PDF. */
  customPages: CustomPage[];
}

/**
 * Content of a `*.smstudio` file. `screenGroups` and `screenOrder` are absent in files saved before
 * screen groups existed, `surfaces` and `activeSurfaceId` in files saved before projection, `cover` and
 * `customPages` in files saved before those were part of the project, `outputMaps` and `activeOutputMapId` in
 * files saved before output maps and `cabling` in files saved before cabling (older files simply load without
 * them). `version` is described at `getProjectFileVersion`. Pictures are inline data URLs; only the autosave
 * leaves them out.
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
  surfaces?: SurfaceConfig[];
  activeSurfaceId?: string;
  outputMaps?: OutputMap[];
  activeOutputMapId?: string;
  cabling?: CablingSetup;
  cover?: ProjectCover;
  customPages?: CustomPage[];
}
