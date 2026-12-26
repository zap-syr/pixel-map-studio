import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  AUTOSAVE_HINT,
  AUTOSAVE_KEY,
  PICTURE_WARNING,
  bindAutosaveFile,
  nextAutosaveWarning,
  readSavedState,
  tryAutosave,
} from '../lib/autosave';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import { onFlush } from '../lib/flush';
import { EMPTY_HISTORY } from '../lib/history';
import { randomId } from '../lib/id';
import { getDesktop } from '../lib/platform';
import StartupNotice from '../components/StartupNotice';
import { createPictureAutosave, joinPictureTabs } from '../lib/pictureAutosave';
import { createIndexedDbPictureStorage } from '../lib/pictureStorage';
import { createCanvas, createNewProject, isNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import { getTakenIds, createAutosaveFile, parseProjectFile, parseProjectValue, remapForMerge } from '../lib/projectFile';
import { getProjectFiles } from '../lib/projectFiles';
import { collectPictures, stripPictureData } from '../lib/projectPictures';
import { nextGroupName } from '../lib/screenGroups';
import type { DocumentRef } from '../types/desktop';
import type { ProjectData } from '../types/project';
import { CablingContext, type CablingContextValue } from './CablingContext';
import { CanvasesContext, type CanvasesContextValue } from './CanvasesContext';
import { OutputsContext, type OutputsContextValue } from './OutputsContext';
import { PagesContext, type PagesContextValue } from './PagesContext';
import { PatternsContext, type PatternsContextValue } from './PatternsContext';
import { ProjectContext, type ProjectContextValue } from './ProjectContext';
import { appSettings, newProjectCabling } from './appSettingsStore';
import { currentStamp } from './historyStamp';
import { getContent, projectReducer, savedKeyOf, type ProjectAction, type ProjectState } from './projectReducer';
import { SurfacesContext, type SurfacesContextValue } from './SurfacesContext';
import { ensureSurfaces } from './surfacesReducer';

const AUTOSAVE_DELAY_MS = 500;
/** The app is shown after this long even when the pictures are still being read. */
const STARTUP_WAIT_MS = 2000;

let reportUnstored: (unstored: boolean) => void = () => {};
let allowWrites: () => void = () => {};
/** One for the app: it remembers which pictures are stored, so none is written twice. */
const pictureAutosave = createPictureAutosave(createIndexedDbPictureStorage(), {
  onStatus: (unstored) => reportUnstored(unstored),
  // Nothing is written before this tab holds its lock
  ready: new Promise<void>((resolve) => (allowWrites = resolve)),
});
let joined = false;

/** The project as it is saved now; null when there is none or it cannot be read. */
function readSavedProject(): ProjectData | null {
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    const result = saved ? parseProjectFile(saved, undefined, true) : null;
    return result?.ok ? result.project : null;
  } catch {
    return null;
  }
}

/** Takes the lock of this tab, deleting unused pictures first when it is the only one. */
function joinTabs({ state, restored }: InitialState) {
  if (joined) return;
  joined = true;
  const own = [...collectPictures(state).keys()];
  const clean = async () => {
    // Read under the lock: another tab may have saved since this one started
    const saved = readSavedProject();
    if (saved) await pictureAutosave.collectGarbage(new Set([...own, ...collectPictures(saved).keys()]));
  };
  // Without a restored project nothing is known about what is still used
  void joinPictureTabs(navigator.locks, restored ? clean : null).then(allowWrites);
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
      const raw: unknown = JSON.parse(saved);
      const result = parseProjectValue(raw, undefined, true);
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
          outputMaps: result.project.outputMaps,
          activeOutputMapId: result.project.activeOutputMapId,
          selectedSliceIds: [],
          cabling: result.project.cabling,
          cover: result.project.cover,
          customPages: result.project.customPages,
          lastDeletion: null,
          deletionCount: 0,
          history: EMPTY_HISTORY,
          ...readSavedState(raw),
        };
        // Without a remembered save only an untouched new project counts as unchanged. A project of a file has one,
        // unless the file turned out to differ (see the check below)
        const content = getContent(state);
        if (state.savedKey === null && !state.file && isNewProject(content)) state.savedKey = contentKey(content);
        return { state, restored: true };
      }
    }
  } catch {
    // Storage can be unavailable (private window, blocked site data): start with an empty project
  }

  const project = createNewProject({}, {}, newProjectCabling());
  const state: ProjectState = {
    projectName: project.name,
    patterns: project.patterns,
    screenGroups: project.screenGroups,
    screenOrder: project.screenOrder,
    activeId: project.activePatternId,
    canvases: project.canvases,
    activeCanvasId: project.activeCanvasId,
    selectedItemIds: [],
    surfaces: project.surfaces,
    activeSurfaceId: project.activeSurfaceId,
    outputMaps: project.outputMaps,
    activeOutputMapId: project.activeOutputMapId,
    selectedSliceIds: [],
    cabling: project.cabling,
    cover: project.cover,
    customPages: project.customPages,
    lastDeletion: null,
    deletionCount: 0,
    history: EMPTY_HISTORY,
    savedKey: contentKey(project),
  };
  return { state, restored: false };
}

/** Holds the whole project state: patterns (generator) and canvases (interactive canvas). */
export function ProjectProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(createInitialState);
  const [state, baseDispatch] = useReducer(projectReducer, initial.state);
  // Stamped here, while the event that caused the action is still going on
  const dispatch = useCallback(
    (action: ProjectAction) => baseDispatch({ ...action, stamp: currentStamp(action.type) }),
    [],
  );
  const [projectEpoch, setProjectEpoch] = useState(0);
  // What the last autosave could not store; cleared as soon as an attempt succeeds again
  const [projectWarning, setProjectWarning] = useState<ProjectContextValue['autosaveWarning']>(null);
  const [picturesUnstored, setPicturesUnstored] = useState(false);
  const autosaveWarning = projectWarning ?? (picturesUnstored ? PICTURE_WARNING : null);
  // Until they are read, pictures without data are loading, not missing
  const [picturesLoading, setPicturesLoading] = useState(() => collectPictures(initial.state).size > 0);
  const [waited, setWaited] = useState(false);

  useEffect(() => {
    reportUnstored = setPicturesUnstored;
    joinTabs(initial);
    let cancelled = false;
    void pictureAutosave.load(collectPictures(initial.state).keys()).then((pictures) => {
      if (cancelled) return;
      dispatch({ type: 'pictures/hydrate', pictures });
      setPicturesLoading(false);
    });
    const timer = setTimeout(() => setWaited(true), STARTUP_WAIT_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [initial, dispatch]);

  const [checkFile] = useState(() => (file: DocumentRef): Promise<void> => {
    const checked = (same: boolean) => dispatch({ type: 'project/checked', file, same });
    const reading = getProjectFiles()?.read(file.id);
    if (!reading) return Promise.resolve();
    return reading.then(
      (read) => checked(read.status === 'opened' && read.revision === file.revision),
      () => checked(false),
    );
  });

  // The autosave can be older than the file (it failed, or the app ended first): such a project is not saved
  useEffect(() => {
    if (initial.state.file) void checkFile(initial.state.file);
  }, [initial, checkFile]);

  // A file that could not be read, as on a drive that was away, is looked at again when the window is returned to
  useEffect(() => {
    const file = state.outdated;
    if (!file || file !== state.file) return;
    let checking = false;
    const again = () => {
      // One at a time: a read of a drive that hangs does not end soon
      if (checking) return;
      checking = true;
      void checkFile(file).finally(() => {
        checking = false;
      });
    };
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, [state.outdated, state.file, checkFile]);

  /** What the last autosave was made of as far as files go. */
  const stored = useRef({
    savedKey: initial.state.savedKey,
    outdated: initial.state.outdated !== undefined,
    file: initial.state.file,
  });
  /** The autosave that is still waiting for its delay, and the one started last. */
  const pendingSave = useRef<(() => void) | null>(null);
  const lastSave = useRef<Promise<void>>(Promise.resolve());

  // Before the desktop window closes, nothing may still be waiting
  useEffect(
    () =>
      onFlush(async () => {
        pendingSave.current?.();
        await lastSave.current;
        await pictureAutosave.settled();
      }),
    [],
  );

  const savedKey = savedKeyOf(state);
  // With the file in the autosave the next start checks it again, and knows until then what was found before. A
  // browser keeps no file, so there the finding takes the place of the key
  const storedKey = getDesktop() && state.file ? state.savedKey : savedKey;
  const storedOutdated = Boolean(getDesktop()) && savedKey !== state.savedKey;

  // Debounced autosave: selection and view state are not part of the saved project
  useEffect(() => {
    const save = () => {
      clearTimeout(timer);
      pendingSave.current = null;
      stored.current = { savedKey: storedKey, outdated: storedOutdated, file: state.file };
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
        outputMaps: state.outputMaps,
        activeOutputMapId: state.activeOutputMapId,
        cabling: state.cabling,
        cover: state.cover,
        customPages: state.customPages,
      };
      // The pictures are stored first, so the JSON never refers to one that is not there yet
      lastSave.current = pictureAutosave.save(collectPictures(data), () => {
        // Quota exceeded or blocked storage: the work goes on, the UI shows a warning (see AutosaveWarning)
        // (the storage object is only touched inside tryAutosave, because even reading `localStorage` can throw)
        const result = tryAutosave(
          { setItem: (key, value) => localStorage.setItem(key, value) },
          AUTOSAVE_KEY,
          // A project without a file has no `file` field, and none in a browser: its file handle ends with the page
          () =>
            JSON.stringify({
              ...createAutosaveFile(stripPictureData(data)),
              savedKey: storedKey,
              ...bindAutosaveFile(data, getDesktop() ? state.file : undefined, newProjectCabling()),
              outdated: storedOutdated || undefined,
            }),
        );
        const reason = nextAutosaveWarning(result);
        const warning = reason ? { reason, hint: AUTOSAVE_HINT } : null;
        // The same warning again keeps its object, so nothing renders for it
        setProjectWarning((current) => (current?.reason === warning?.reason ? current : warning));
      });
    };
    pendingSave.current = save;
    // A file was saved or opened: stored at once, so the autosave does not stay behind the file
    const filed =
      stored.current.savedKey !== storedKey ||
      stored.current.outdated !== storedOutdated ||
      stored.current.file !== state.file;
    const timer = setTimeout(save, filed ? 0 : AUTOSAVE_DELAY_MS);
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
    state.outputMaps,
    state.activeOutputMapId,
    state.cabling,
    state.cover,
    state.customPages,
    storedKey,
    storedOutdated,
    state.file,
  ]);

  // Cheap on every edit: only the objects that changed are read again
  const currentKey = contentKey(getContent(state));
  const unsaved = savedKey !== currentKey;

  // The window of macOS marks an edited document and knows its file
  useEffect(() => {
    getDesktop()?.showDocumentState(unsaved, state.file?.id ?? null);
  }, [unsaved, state.file]);

  const pagesValue = useMemo<PagesContextValue>(
    () => ({ cover: state.cover, customPages: state.customPages, picturesLoading, dispatch }),
    [state.cover, state.customPages, picturesLoading, dispatch],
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
          .map((sourceId) => ({ sourceId, id: randomId() }));
        dispatch({ type: 'surfaces/duplicate', copies });
        return copies.map((c) => c.id);
      },
      removeSurfaces: (ids, listSelection) => dispatch({ type: 'surfaces/remove', ids, listSelection }),
      updateSurface: (id, patch) => dispatch({ type: 'surfaces/update', id, patch }),
      selectSurface: (id) => dispatch({ type: 'surfaces/select', id }),
    };
  }, [state.surfaces, state.activeSurfaceId, dispatch]);

  const patternsValue = useMemo<PatternsContextValue>(() => {
    const activePattern = state.patterns.find((p) => p.id === state.activeId) ?? state.patterns[0];
    if (!activePattern) throw new Error('Pattern list cannot be empty');

    return {
      patterns: state.patterns,
      screenGroups: state.screenGroups,
      screenOrder: state.screenOrder,
      activePattern,
      addPattern: () =>
        dispatch({ type: 'add', pattern: createDefaultPattern(appSettings.getState().screen), autoName: true }),
      duplicatePattern: (id) => {
        const source = state.patterns.find((p) => p.id === id);
        if (!source) return null;
        const copyId = randomId();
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
        const groupId = randomId();
        dispatch({ type: 'group/create', groupId, name: nextGroupName(state.screenGroups), screenIds });
        return groupId;
      },
      renameGroup: (id, name) => dispatch({ type: 'group/rename', id, name }),
      toggleGroup: (id, collapsed) => dispatch({ type: 'group/toggle', id, collapsed }),
      ungroup: (id) => dispatch({ type: 'group/ungroup', id }),
      moveScreens: (screenIds, target) => dispatch({ type: 'screens/move', screenIds, target }),
      moveGroup: (id, target) => dispatch({ type: 'group/move', id, target }),
    };
  }, [state.patterns, state.screenGroups, state.screenOrder, state.activeId, dispatch]);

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
            id: randomId(),
            name: source.name,
            items: source.items.map((i) => ({ ...i, id: randomId() })),
          },
        });
      },
      removeCanvas: (id, checked) => dispatch({ type: 'canvas/remove', id, checked }),
      renameCanvas: (id, name) => dispatch({ type: 'canvas/rename', id, name }),
      selectCanvas: (id) => dispatch({ type: 'canvas/select', id }),
      addItem: (patternId, position) =>
        dispatch({ type: 'canvas/addItem', itemId: randomId(), patternId, position }),
      addItems: (entries) =>
        dispatch({
          type: 'canvas/addItems',
          entries: entries.map((e) => ({ ...e, itemId: randomId() })),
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
  }, [state.canvases, state.activeCanvasId, state.selectedItemIds, dispatch]);

  const outputsValue = useMemo<OutputsContextValue>(
    () => ({
      maps: state.outputMaps,
      activeMap: state.outputMaps.find((m) => m.id === state.activeOutputMapId) ?? null,
      selectedSliceIds: state.selectedSliceIds,
      // The name is given by the reducer; new ids come from a seed
      addMap: () => dispatch({ type: 'outputs/addMap', id: randomId() }),
      duplicateMap: (sourceId) => dispatch({ type: 'outputs/duplicateMap', sourceId, seed: randomId() }),
      removeMap: (id, checked) => dispatch({ type: 'outputs/removeMap', id, checked }),
      renameMap: (id, name) => dispatch({ type: 'outputs/renameMap', id, name }),
      selectMap: (id) => dispatch({ type: 'outputs/selectMap', id }),
      addOutputs: (request) => dispatch({ type: 'outputs/addOutputs', request, seed: randomId() }),
      updateOutput: (outputId, patch) => dispatch({ type: 'outputs/updateOutput', outputId, patch }),
      moveOutput: (outputId, step) => dispatch({ type: 'outputs/moveOutput', outputId, step }),
      removeOutput: (outputId) => dispatch({ type: 'outputs/removeOutput', outputId }),
      addScreen: (patternId) => dispatch({ type: 'outputs/addScreen', patternId, seed: randomId() }),
      placeScreens: (outputId, entries) =>
        dispatch({ type: 'outputs/placeScreens', outputId, entries, seed: randomId() }),
      removeScreen: (patternId) => dispatch({ type: 'outputs/removeScreen', patternId }),
      autoPlace: () => dispatch({ type: 'outputs/autoPlace', seed: randomId() }),
      moveSlice: (sliceId, outputId, x, y) => dispatch({ type: 'outputs/moveSlice', sliceId, outputId, x, y }),
      moveSlices: (sliceIds, dx, dy) => dispatch({ type: 'outputs/moveSlices', sliceIds, dx, dy }),
      setPosition: (sliceId, position) => dispatch({ type: 'outputs/setPosition', sliceId, ...position }),
      rotate: (sliceIds) => dispatch({ type: 'outputs/rotate', sliceIds }),
      removeSlices: (sliceIds) => dispatch({ type: 'outputs/removeSlices', sliceIds }),
      split: (sliceId, split) => dispatch({ type: 'outputs/split', sliceId, split, seed: randomId() }),
      acceptGrid: (patternId) => dispatch({ type: 'outputs/acceptGrid', patternId }),
      select: (sliceIds) => dispatch({ type: 'outputs/select', sliceIds }),
      toggle: (sliceId) => dispatch({ type: 'outputs/toggle', sliceId }),
      selectAll: () => dispatch({ type: 'outputs/selectAll' }),
    }),
    [state.outputMaps, state.activeOutputMapId, state.selectedSliceIds, dispatch],
  );

  const cablingValue = useMemo<CablingContextValue>(
    () => ({ cabling: state.cabling, dispatch }),
    [state.cabling, dispatch],
  );

  const projectValue = useMemo<ProjectContextValue>(
    () => ({
      projectName: state.projectName,
      savedKey: savedKeyOf(state),
      unsaved,
      file: state.file,
      unchecked: state.unchecked !== undefined && state.unchecked === state.file,
      markSaved: (saved, file) => dispatch({ type: 'project/saved', key: contentKey(saved), file }),
      checkFile,
      projectEpoch,
      autosaveWarning,
      lastDeletion: state.lastDeletion,
      dismissDeletion: (id) => dispatch({ type: 'deletion/dismiss', id }),
      undoStep: state.history.past[state.history.past.length - 1] ?? null,
      redoStep: state.history.future[0] ?? null,
      undo: (deletionId) => dispatch({ type: 'history/undo', deletionId }),
      redo: () => dispatch({ type: 'history/redo' }),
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
        outputMaps: state.outputMaps,
        activeOutputMapId: state.activeOutputMapId,
        cabling: state.cabling,
        cover: state.cover,
        customPages: state.customPages,
      }),
      replaceProject: (project, file) => {
        setProjectEpoch((n) => n + 1);
        dispatch({ type: 'project/replace', project, file });
      },
      addProject: (project) => {
        const merged = remapForMerge(project, getTakenIds(getContent(state)));
        dispatch({
          type: 'project/append',
          patterns: merged.patterns,
          screenGroups: merged.screenGroups,
          screenOrder: merged.screenOrder,
          canvases: merged.canvases,
          surfaces: merged.surfaces,
          outputMaps: merged.outputMaps,
          cabling: merged.cabling,
          newCabling: newProjectCabling(),
          cover: merged.cover,
          customPages: merged.customPages,
        });
      },
    }),
    [state, unsaved, autosaveWarning, projectEpoch, checkFile, dispatch],
  );

  if (picturesLoading && !waited) return <StartupNotice />;

  return (
    <PatternsContext.Provider value={patternsValue}>
      <CanvasesContext.Provider value={canvasesValue}>
        <SurfacesContext.Provider value={surfacesValue}>
          <PagesContext.Provider value={pagesValue}>
            <OutputsContext.Provider value={outputsValue}>
              <CablingContext.Provider value={cablingValue}>
                <ProjectContext.Provider value={projectValue}>{children}</ProjectContext.Provider>
              </CablingContext.Provider>
            </OutputsContext.Provider>
          </PagesContext.Provider>
        </SurfacesContext.Provider>
      </CanvasesContext.Provider>
    </PatternsContext.Provider>
  );
}
