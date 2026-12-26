/** The state of the project as the autosave holds it (pure). */
import { readAsNew, readSavedState } from '../lib/autosave';
import { EMPTY_HISTORY } from '../lib/history';
import { isNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import { parseProjectValue } from '../lib/projectFile';
import { isLeftBehind } from '../lib/saveStep';
import { createdWith, getContent, type ProjectState } from './projectReducer';
import { ensureSurfaces } from './surfacesReducer';

/** From the parsed autosave; null when it holds no valid project. `bound`: see `readSavedState`. */
export function restoreState(raw: unknown, bound?: { id: string | null } | null): ProjectState | null {
  const result = parseProjectValue(raw, undefined, true);
  if (!result.ok) return null;
  const state: ProjectState = {
    projectName: result.project.name,
    patterns: result.project.patterns,
    screenGroups: result.project.screenGroups,
    screenOrder: result.project.screenOrder,
    activeId: result.project.activePatternId,
    canvases: result.project.canvases,
    activeCanvasId: result.project.activeCanvasId,
    selectedItemIds: [],
    ...ensureSurfaces(result.project.surfaces, result.project.activeSurfaceId),
    outputMaps: result.project.outputMaps,
    activeOutputMapId: result.project.activeOutputMapId,
    selectedSliceIds: [],
    cabling: result.project.cabling,
    cover: result.project.cover,
    customPages: result.project.customPages,
    lastDeletion: null,
    deletionCount: 0,
    history: EMPTY_HISTORY,
    ...readSavedState(raw, bound),
    ...(readAsNew(raw) && { createdWith: createdWith(result.project.cabling) }),
  };
  // A state that the app has moved on from (a killed app) is in no file: the one it names may hold anything by now
  if (state.file && isLeftBehind(state.file.id, bound)) state.savedKey = null;
  // Without a remembered save only an untouched new project counts as unchanged. A project of a file has one,
  // unless the file turned out to differ (see the check of the provider)
  const content = getContent(state);
  if (state.savedKey === null && !state.file && isNewProject(content)) state.savedKey = contentKey(content);
  return state;
}
