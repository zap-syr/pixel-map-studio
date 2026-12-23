import { useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { AUTOSAVE_HINT, AUTOSAVE_KEY, PICTURE_WARNING, nextAutosaveWarning, tryAutosave } from '../lib/autosave';
import { createDefaultCover } from '../lib/customPages';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import { getHeldData } from '../lib/deletion';
import { createPictureAutosave, whenOnlyTab } from '../lib/pictureAutosave';
import { createIndexedDbPictureStorage } from '../lib/pictureStorage';
import { getTakenIds, createProjectFile, parseProjectFile, remapForMerge } from '../lib/projectFile';
import { collectPictures, stripPictureData } from '../lib/projectPictures';
import { nextGroupName } from '../lib/screenGroups';
import type { CanvasProject } from '../types/canvas';
import { DEFAULT_PROJECT_NAME, type ProjectData } from '../types/project';
import { CanvasesContext, type CanvasesContextValue } from './CanvasesContext';
import { PagesContext, type PagesContextValue } from './PagesContext';
import { PatternsContext, type PatternsContextValue } from './PatternsContext';
import { ProjectContext, type ProjectContextValue } from './ProjectContext';
import { projectReducer, type ProjectState } from './projectReducer';
import { SurfacesContext, type SurfacesContextValue } from './SurfacesContext';
import { ensureSurfaces } from './surfacesReducer';

const AUTOSAVE_DELAY_MS = 500;

let picturesFailed = false;
/** One for the app: it remembers which pictures are stored, so none is written twice. */
const pictureAutosave = createPictureAutosave(createIndexedDbPictureStorage(), (failed) => {
  picturesFailed = failed;
});
let cleanedUp = false;

function createCanvas(index: number): CanvasProject {
  return { id: crypto.randomUUID(), name: `Canvas ${index}`, items: [] };
}

interface InitialState {
  state: ProjectState;
  /** The state is the autosaved project (only then are unused pictures deleted). */
  restored: boolean;
}

function createInitialState(): InitialState {
  // Restore the autosaved project when there is a valid one
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    if (saved) {
      const result = parseProjectFile(saved, undefined, true);
      if (result.ok) {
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
          cover: result.project.cover,
          customPages: result.project.customPages,
          lastDeletion: null,
          deletionCount: 0,
        };
        return { state, restored: true };
      }
    }
  } catch {
    // Storage can be unavailable (private window, blocked site data): start with an empty project
  }

  const pattern = createDefaultPattern();
  const canvas = createCanvas(1);
  const state: ProjectState = {
    projectName: DEFAULT_PROJECT_NAME,
    patterns: [pattern],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: pattern.id }],
    activeId: pattern.id,
    canvases: [canvas],
    activeCanvasId: canvas.id,
    selectedItemIds: [],
    ...ensureSurfaces([], ''),
    cover: createDefaultCover(),
    customPages: [],
    lastDeletion: null,
    deletionCount: 0,
  };
  return { state, restored: false };
}

/** Holds the whole project state: patterns (generator) and canvases (interactive canvas). */
export function ProjectProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(createInitialState);
  const [state, dispatch] = useReducer(projectReducer, initial.state);
  const [projectEpoch, setProjectEpoch] = useState(0);
  // What the last autosave could not store; cleared as soon as an attempt succeeds again
  const [autosaveWarning, setAutosaveWarning] = useState<ProjectContextValue['autosaveWarning']>(null);
  // A project with pictures is shown once they are read, so none of them ever looks missing for a moment
  const [ready, setReady] = useState(() => collectPictures(initial.state).size === 0);

  useEffect(() => {
    const ids = [...collectPictures(initial.state).keys()];
    let cancelled = false;
    void pictureAutosave.load(ids).then((pictures) => {
      if (cancelled) return;
      dispatch({ type: 'pictures/hydrate', pictures });
      setReady(true);
    });
    if (initial.restored && !cleanedUp) {
      cleanedUp = true;
      void whenOnlyTab(() => pictureAutosave.collectGarbage(new Set(ids)));
    }
    return () => {
      cancelled = true;
    };
  }, [initial]);

  // Debounced autosave: selection and view state are not part of the saved project
  useEffect(() => {
    const timer = setTimeout(() => {
      const data: ProjectData = {
        name: state.projectName,
        patterns: state.patterns,
        screenGroups: state.screenGroups,
        screenOrder: state.screenOrder,
        canvases: state.canvases,
        activePatternId: state.activeId,
        activeCanvasId: state.activeCanvasId,
        surfaces: state.surfaces,
        activeSurfaceId: state.activeSurfaceId,
        cover: state.cover,
        customPages: state.customPages,
      };
      // The pictures are stored first, so the JSON never refers to one that is not there yet
      void pictureAutosave.save(collectPictures(data), () => {
        // Quota exceeded or blocked storage: the work goes on, the UI shows a warning (see AutosaveWarning)
        // (the storage object is only touched inside tryAutosave, because even reading `localStorage` can throw)
        const result = tryAutosave(
          { setItem: (key, value) => localStorage.setItem(key, value) },
          AUTOSAVE_KEY,
          () => JSON.stringify(createProjectFile(stripPictureData(data))),
        );
        const reason = nextAutosaveWarning(result);
        const warning = reason ? { reason, hint: AUTOSAVE_HINT } : picturesFailed ? PICTURE_WARNING : null;
        // The same warning again keeps its object, so nothing renders for it
        setAutosaveWarning((current) => (current?.reason === warning?.reason ? current : warning));
      });
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [
    state.projectName,
    state.patterns,
    state.screenGroups,
    state.screenOrder,
    state.canvases,
    state.activeId,
    state.activeCanvasId,
    state.surfaces,
    state.activeSurfaceId,
    state.cover,
    state.customPages,
  ]);

  const pagesValue = useMemo<PagesContextValue>(
    () => ({ cover: state.cover, customPages: state.customPages, dispatch }),
    [state.cover, state.customPages],
  );

  const surfacesValue = useMemo<SurfacesContextValue>(() => {
    const activeSurface = state.surfaces.find((s) => s.id === state.activeSurfaceId) ?? state.surfaces[0];
    if (!activeSurface) throw new Error('Surface list cannot be empty');

    return {
      surfaces: state.surfaces,
      activeSurface,
      addSurface: () => dispatch({ type: 'surfaces/add', surface: createDefaultSurface(), autoName: true }),
      duplicateSurfaces: (ids) => {
        const copies = ids
          .filter((id) => state.surfaces.some((s) => s.id === id))
          .map((sourceId) => ({ sourceId, id: crypto.randomUUID() }));
        dispatch({ type: 'surfaces/duplicate', copies });
        return copies.map((c) => c.id);
      },
      removeSurfaces: (ids, listSelection) => dispatch({ type: 'surfaces/remove', ids, listSelection }),
      updateSurface: (id, patch) => dispatch({ type: 'surfaces/update', id, patch }),
      selectSurface: (id) => dispatch({ type: 'surfaces/select', id }),
    };
  }, [state.surfaces, state.activeSurfaceId]);

  const patternsValue = useMemo<PatternsContextValue>(() => {
    const activePattern = state.patterns.find((p) => p.id === state.activeId) ?? state.patterns[0];
    if (!activePattern) throw new Error('Pattern list cannot be empty');

    return {
      patterns: state.patterns,
      screenGroups: state.screenGroups,
      screenOrder: state.screenOrder,
      activePattern,
      addPattern: () => dispatch({ type: 'add', pattern: createDefaultPattern(), autoName: true }),
      duplicatePattern: (id) => {
        const source = state.patterns.find((p) => p.id === id);
        if (!source) return null;
        const copyId = crypto.randomUUID();
        dispatch({
          type: 'duplicate',
          sourceId: id,
          pattern: { ...source, id: copyId },
        });
        return copyId;
      },
      removePatterns: (ids, listSelection) => dispatch({ type: 'screens/remove', ids, listSelection }),
      updatePattern: (id, patch) => dispatch({ type: 'update', id, patch }),
      selectPattern: (id) => dispatch({ type: 'select', id }),
      togglePanel: (id, row, col, removed) => dispatch({ type: 'togglePanel', id, row, col, removed }),
      createGroup: (screenIds) => {
        const groupId = crypto.randomUUID();
        dispatch({ type: 'group/create', groupId, name: nextGroupName(state.screenGroups), screenIds });
        return groupId;
      },
      renameGroup: (id, name) => dispatch({ type: 'group/rename', id, name }),
      toggleGroup: (id, collapsed) => dispatch({ type: 'group/toggle', id, collapsed }),
      ungroup: (id) => dispatch({ type: 'group/ungroup', id }),
      moveScreens: (screenIds, target) => dispatch({ type: 'screens/move', screenIds, target }),
      moveGroup: (id, target) => dispatch({ type: 'group/move', id, target }),
    };
  }, [state.patterns, state.screenGroups, state.screenOrder, state.activeId]);

  const canvasesValue = useMemo<CanvasesContextValue>(() => {
    const activeCanvas = state.canvases.find((c) => c.id === state.activeCanvasId) ?? state.canvases[0];
    if (!activeCanvas) throw new Error('Canvas list cannot be empty');

    return {
      canvases: state.canvases,
      activeCanvas,
      selectedItemIds: state.selectedItemIds,
      // The name is given by the reducer
      addCanvas: () => dispatch({ type: 'canvas/add', canvas: createCanvas(1), autoName: true }),
      duplicateCanvas: (id) => {
        const source = state.canvases.find((c) => c.id === id);
        if (!source) return;
        dispatch({
          type: 'canvas/duplicate',
          sourceId: id,
          canvas: {
            id: crypto.randomUUID(),
            name: source.name,
            items: source.items.map((i) => ({ ...i, id: crypto.randomUUID() })),
          },
        });
      },
      removeCanvas: (id, checked) => dispatch({ type: 'canvas/remove', id, checked }),
      renameCanvas: (id, name) => dispatch({ type: 'canvas/rename', id, name }),
      selectCanvas: (id) => dispatch({ type: 'canvas/select', id }),
      addItem: (patternId, position) =>
        dispatch({ type: 'canvas/addItem', itemId: crypto.randomUUID(), patternId, position }),
      addItems: (entries) =>
        dispatch({
          type: 'canvas/addItems',
          entries: entries.map((e) => ({ ...e, itemId: crypto.randomUUID() })),
        }),
      moveItem: (itemId, x, y) => dispatch({ type: 'canvas/moveItem', itemId, x, y }),
      moveItems: (itemIds, dx, dy) => dispatch({ type: 'canvas/moveItems', itemIds, dx, dy }),
      removeItem: (itemId) => dispatch({ type: 'canvas/removeItem', itemId }),
      removeItems: (itemIds) => dispatch({ type: 'canvas/removeItems', itemIds }),
      selectItem: (itemId) => dispatch({ type: 'canvas/selectItem', itemId }),
      setSelection: (itemIds) => dispatch({ type: 'canvas/setSelection', itemIds }),
      toggleSelection: (itemId) => dispatch({ type: 'canvas/toggleSelection', itemId }),
      selectAll: () => dispatch({ type: 'canvas/selectAll' }),
    };
  }, [state.canvases, state.activeCanvasId, state.selectedItemIds]);

  const projectValue = useMemo<ProjectContextValue>(
    () => ({
      projectName: state.projectName,
      projectEpoch,
      autosaveWarning,
      lastDeletion: state.lastDeletion,
      undoDeletion: (id) => dispatch({ type: 'deletion/undo', id }),
      dismissDeletion: (id) => dispatch({ type: 'deletion/dismiss', id }),
      setProjectName: (name) => dispatch({ type: 'project/rename', name }),
      getProjectData: () => ({
        name: state.projectName,
        patterns: state.patterns,
        screenGroups: state.screenGroups,
        screenOrder: state.screenOrder,
        canvases: state.canvases,
        activePatternId: state.activeId,
        activeCanvasId: state.activeCanvasId,
        surfaces: state.surfaces,
        activeSurfaceId: state.activeSurfaceId,
        cover: state.cover,
        customPages: state.customPages,
      }),
      replaceProject: (project) => {
        setProjectEpoch((n) => n + 1);
        dispatch({ type: 'project/replace', project });
      },
      addProject: (project) => {
        // Ids held by the undo record are taken too: Undo after the import must not create duplicates
        const held = getHeldData(state.lastDeletion);
        const merged = remapForMerge(
          project,
          getTakenIds({
            patterns: [...state.patterns, ...held.patterns],
            screenGroups: [...state.screenGroups, ...held.screenGroups],
            canvases: [...state.canvases, ...held.canvases],
            surfaces: [...state.surfaces, ...held.surfaces],
            cover: state.cover,
            customPages: [...state.customPages, ...held.customPages],
          }),
        );
        dispatch({
          type: 'project/append',
          patterns: merged.patterns,
          screenGroups: merged.screenGroups,
          screenOrder: merged.screenOrder,
          canvases: merged.canvases,
          surfaces: merged.surfaces,
          cover: merged.cover,
          customPages: merged.customPages,
        });
      },
    }),
    [state, autosaveWarning, projectEpoch],
  );

  if (!ready) return null;

  return (
    <PatternsContext.Provider value={patternsValue}>
      <CanvasesContext.Provider value={canvasesValue}>
        <SurfacesContext.Provider value={surfacesValue}>
          <PagesContext.Provider value={pagesValue}>
            <ProjectContext.Provider value={projectValue}>{children}</ProjectContext.Provider>
          </PagesContext.Provider>
        </SurfacesContext.Provider>
      </CanvasesContext.Provider>
    </PatternsContext.Provider>
  );
}
