import { getItemRects, getNextItemPosition } from '../lib/canvasCalc';
import { nextCopyName } from '../lib/copyName';
import {
  captureCanvasDeletion,
  captureItemsDeletion,
  capturePagesDeletion,
  capturePictureDeletion,
  captureScreensDeletion,
  captureSurfacesDeletion,
  getUndoBlock,
  hydrateDeletion,
  restoreDeletion,
  type Deletion,
  type ListSelection,
} from '../lib/deletion';
import { nextNumberedName } from '../lib/names';
import { contentKey, type ProjectContent } from '../lib/projectChanges';
import { hydratePictures } from '../lib/projectPictures';
import {
  addScreenToLayout,
  createGroup,
  moveGroup,
  moveScreens,
  normalizeLayout,
  renameGroup,
  setGroupCollapsed,
  sortByLayout,
  ungroup,
} from '../lib/screenGroups';
import type { CanvasItem, CanvasProject } from '../types/canvas';
import type { DocumentRef } from '../types/desktop';
import { pagesReducer, type PagesAction } from './pagesReducer';
import { patternsReducer, type PatternsAction } from './patternsReducer';
import { MAX_CUSTOM_PAGES, type CustomPage, type ProjectCover } from '../types/customPage';
import { ensureSurfaces, removeSurfaces, surfacesReducer, type SurfacesAction } from './surfacesReducer';
import type { PatternConfig } from '../types/pattern';
import type { ProjectData } from '../types/project';
import type { DropTarget, ScreenGroup, ScreenLayout, ScreenOrderEntry } from '../types/screenGroup';
import type { SurfaceConfig } from '../types/surface';

export interface ProjectState {
  projectName: string;
  /** Screens, always kept in the order of the screens list (groups flattened). */
  patterns: PatternConfig[];
  /** Groups of the screens list. */
  screenGroups: ScreenGroup[];
  /** Top-level rows of the screens list: screens that are in no group, and groups. */
  screenOrder: ScreenOrderEntry[];
  activeId: string;
  canvases: CanvasProject[];
  activeCanvasId: string;
  /** Ids of the selected items of the active canvas. */
  selectedItemIds: string[];
  /** Projection surfaces, never empty. */
  surfaces: SurfaceConfig[];
  activeSurfaceId: string;
  /** Cover of the PDF. */
  cover: ProjectCover;
  /** Own pages of the PDF, in their printed order. */
  customPages: CustomPage[];
  /** The deletion that can still be undone; never saved. Only the last one is kept. */
  lastDeletion: Deletion | null;
  /** Numbers the deletions, so every record has its own identity. */
  deletionCount: number;
  /** Content key of the project as a file holds it (last save, open or new); null when no file is known to. */
  savedKey: string | null;
  /** The file Save writes to (desktop only); absent when the project has none. */
  file?: DocumentRef;
  /** `file`, as long as a check found that it does not hold what `savedKey` says; another file ends it. */
  outdated?: DocumentRef;
  /** `file`, as long as one restored from the autosave has not been read again. */
  unchecked?: DocumentRef;
}

/** `savedKey` as far as it can be trusted: null also while the file was found not to hold it. */
export const savedKeyOf = (state: ProjectState): string | null =>
  state.outdated && state.outdated === state.file ? null : state.savedKey;

/** The part of the state that goes into a project file and counts as a change. */
export function getContent(state: ProjectState): ProjectContent {
  return {
    name: state.projectName,
    patterns: state.patterns,
    screenGroups: state.screenGroups,
    screenOrder: state.screenOrder,
    canvases: state.canvases,
    surfaces: state.surfaces,
    cover: state.cover,
    customPages: state.customPages,
  };
}

export type DeletionAction =
  /** Puts the deleted objects back; ignored when `id` is not the current record. */
  | { type: 'deletion/undo'; id: number }
  /** Forgets the record (the toast was closed or timed out). */
  | { type: 'deletion/dismiss'; id: number };

/** Removes screens of the screens list; `listSelection` is the selection there, for the undo. */
export type ScreenRemoveAction = { type: 'screens/remove'; ids: readonly string[]; listSelection?: ListSelection };

export type CanvasAction =
  /** With `autoName` the reducer names it "Canvas N" (first free N). */
  | { type: 'canvas/add'; canvas: CanvasProject; autoName?: boolean }
  /** Inserts the copy right after its source canvas, names it ("{name} COPY", "{name} COPY 2") and makes it active. */
  | { type: 'canvas/duplicate'; sourceId: string; canvas: CanvasProject }
  /** `checked`: the canvas was ticked for batch export (kept for the undo). */
  | { type: 'canvas/remove'; id: string; checked?: boolean }
  | { type: 'canvas/rename'; id: string; name: string }
  | { type: 'canvas/select'; id: string }
  /** Places a screen on the active canvas; without a position it is docked to the right of the others. */
  | { type: 'canvas/addItem'; itemId: string; patternId: string; position?: { x: number; y: number } }
  /**
   * Places several screens at the given positions (a dropped group) and selects the ones that were added;
   * screens already on the canvas, unknown screens and repeated ids are skipped.
   */
  | { type: 'canvas/addItems'; entries: { itemId: string; patternId: string; x: number; y: number }[] }
  | { type: 'canvas/moveItem'; itemId: string; x: number; y: number }
  /** Moves several screens by the same delta (rounded to integer pixels). */
  | { type: 'canvas/moveItems'; itemIds: string[]; dx: number; dy: number }
  | { type: 'canvas/removeItem'; itemId: string }
  | { type: 'canvas/removeItems'; itemIds: string[] }
  | { type: 'canvas/selectItem'; itemId: string | null }
  /** Replaces the selection; ids that are not on the active canvas are ignored. */
  | { type: 'canvas/setSelection'; itemIds: string[] }
  | { type: 'canvas/toggleSelection'; itemId: string }
  | { type: 'canvas/selectAll' };

/** Groups and ordering of the screens list. Multi-selection of rows is UI state, not handled here. */
export type ScreenListAction =
  /** Groups the screens (in list order); the group takes the place of the first of them. */
  | { type: 'group/create'; groupId: string; name: string; screenIds: string[] }
  /** A blank name is ignored. */
  | { type: 'group/rename'; id: string; name: string }
  /** Toggles the collapsed flag, or sets it when `collapsed` is given. */
  | { type: 'group/toggle'; id: string; collapsed?: boolean }
  /** Dissolves the group; its screens stay in the list. */
  | { type: 'group/ungroup'; id: string }
  /** Moves a group row before or after another row. */
  | { type: 'group/move'; id: string; target: DropTarget }
  /** Moves screens into a group or before/after a screen or group row. */
  | { type: 'screens/move'; screenIds: string[]; target: DropTarget };

export type ProjectIoAction =
  | { type: 'project/rename'; name: string }
  /** Replaces the whole project (opened file or new project); it counts as unchanged. */
  | { type: 'project/replace'; project: ProjectData; file?: DocumentRef }
  /**
   * A file was written; `key` is that of the written content, so what changed meanwhile stays unsaved. `file`
   * is the file the project belongs to from now on.
   */
  | { type: 'project/saved'; key: string; file?: DocumentRef }
  /**
   * The file was read again: `same` when it holds what the project on screen is based on. If not, or if it could
   * not be read, the project is not saved; a later check can say otherwise, as of a drive that is back.
   */
  | { type: 'project/checked'; file: DocumentRef; same: boolean }
  /**
   * Appends imported screens, their groups, canvases, surfaces and custom pages (their ids must already be
   * unique). The imported cover is taken only when the current one has no pictures.
   */
  | {
      type: 'project/append';
      patterns: PatternConfig[];
      screenGroups: ScreenGroup[];
      screenOrder: ScreenOrderEntry[];
      canvases: CanvasProject[];
      surfaces: SurfaceConfig[];
      cover: ProjectCover;
      customPages: CustomPage[];
    };

/** Removes a custom page (it can be undone). */
export type PageRemoveAction = { type: 'pages/remove'; id: string };

/** Puts the picture data back after a load (from the storage of the autosave). */
export type HydrateAction = { type: 'pictures/hydrate'; pictures: ReadonlyMap<string, string> };

/** Removes surfaces; `listSelection` is the selection of the surfaces list, for the undo. */
export type SurfaceRemoveAction = { type: 'surfaces/remove'; ids: readonly string[]; listSelection?: ListSelection };

export type ProjectAction =
  | Exclude<PatternsAction, { type: 'remove' }>
  | ScreenRemoveAction
  | CanvasAction
  | ScreenListAction
  | ProjectIoAction
  | SurfacesAction
  | SurfaceRemoveAction
  | PagesAction
  | PageRemoveAction
  | HydrateAction
  | DeletionAction;

function getLayout(state: ProjectState): ScreenLayout {
  return { groups: state.screenGroups, order: state.screenOrder };
}

/** Stores a layout and puts `patterns` into its order. */
function withLayout(state: ProjectState, layout: ScreenLayout, patterns: PatternConfig[] = state.patterns): ProjectState {
  return {
    ...state,
    screenGroups: layout.groups,
    screenOrder: layout.order,
    patterns: sortByLayout(patterns, layout),
  };
}

/** Layout repaired against the given patterns, with the patterns sorted to match. */
function applyNormalizedLayout(state: ProjectState, layout: ScreenLayout, patterns: PatternConfig[]): ProjectState {
  return withLayout(state, normalizeLayout(patterns.map((p) => p.id), layout), patterns);
}

function mapActiveCanvas(state: ProjectState, fn: (canvas: CanvasProject) => CanvasProject): CanvasProject[] {
  return state.canvases.map((c) => (c.id === state.activeCanvasId ? fn(c) : c));
}

function getActiveCanvas(state: ProjectState): CanvasProject | undefined {
  return state.canvases.find((c) => c.id === state.activeCanvasId);
}

/** Removes canvas items whose patterns no longer exist. */
function pruneItems(canvases: CanvasProject[], patterns: readonly PatternConfig[]): CanvasProject[] {
  const ids = new Set(patterns.map((p) => p.id));
  return canvases.map((c) => {
    const items = c.items.filter((i) => ids.has(i.patternId));
    return items.length === c.items.length ? c : { ...c, items };
  });
}

/** Keeps only the ids that exist on the canvas, without duplicates. */
function filterToCanvas(canvas: CanvasProject | undefined, ids: readonly string[]): string[] {
  if (!canvas) return [];
  const existing = new Set(canvas.items.map((i) => i.id));
  return [...new Set(ids)].filter((id) => existing.has(id));
}

/** `after` with the record of the deletion that led to it; a deletion that removed nothing changes nothing. */
function recorded(
  before: ProjectState,
  after: ProjectState,
  capture: (id: number) => Deletion | null,
): ProjectState {
  const id = before.deletionCount + 1;
  const lastDeletion = capture(id);
  return lastDeletion ? { ...after, lastDeletion, deletionCount: id } : before;
}

export function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'screens/remove': {
      const next = patternsReducer(
        { patterns: state.patterns, activeId: state.activeId },
        { type: 'remove', ids: action.ids },
      );
      // Remove their instances from all canvases and prune the selection
      const canvases = pruneItems(state.canvases, next.patterns);
      const active = canvases.find((c) => c.id === state.activeCanvasId);
      const removed: ProjectState = applyNormalizedLayout(
        {
          ...state,
          activeId: next.activeId,
          canvases,
          selectedItemIds: filterToCanvas(active, state.selectedItemIds),
        },
        getLayout(state),
        next.patterns,
      );
      return recorded(state, removed, (id) => captureScreensDeletion(id, state, removed, action.listSelection));
    }

    case 'deletion/undo':
      // With no room for it the record stays: it can be undone once there is room
      return state.lastDeletion?.id === action.id && getUndoBlock(state, state.lastDeletion) === null
        ? { ...restoreDeletion(state, state.lastDeletion), lastDeletion: null }
        : state;

    case 'deletion/dismiss':
      return state.lastDeletion?.id === action.id ? { ...state, lastDeletion: null } : state;

    case 'surfaces/add':
    case 'surfaces/duplicate':
    case 'surfaces/update':
    case 'surfaces/select':
      return surfacesReducer(state, action);

    case 'surfaces/remove': {
      const removed = removeSurfaces(state, action.ids);
      return recorded(state, removed, (id) => captureSurfacesDeletion(id, state, removed, action.listSelection));
    }

    case 'cover/update':
    case 'cover/addPictures':
    case 'cover/replacePicture':
    case 'cover/movePicture':
    case 'pages/add':
    case 'pages/update':
    case 'pages/duplicate':
    case 'pages/addPictures':
    case 'pages/replacePicture':
    case 'pages/updatePicture':
    case 'pages/movePicture':
      return pagesReducer(state, action);

    case 'cover/removePicture':
    case 'pages/removePicture': {
      const removed = pagesReducer(state, action);
      const holder = action.type === 'pages/removePicture' ? action.pageId : null;
      return recorded(state, removed, (id) => capturePictureDeletion(id, state, removed, holder));
    }

    case 'pages/remove': {
      const removed = { ...state, customPages: state.customPages.filter((p) => p.id !== action.id) };
      return recorded(state, removed, (id) => capturePagesDeletion(id, state, removed));
    }

    case 'pictures/hydrate':
      // The undo record too: what was removed while the pictures were loading must come back with them
      return {
        ...hydratePictures(state, action.pictures),
        lastDeletion: state.lastDeletion && hydrateDeletion(state.lastDeletion, action.pictures),
      };

    case 'canvas/add': {
      const canvas = action.autoName
        ? { ...action.canvas, name: nextNumberedName('Canvas', state.canvases.map((c) => c.name)) }
        : action.canvas;
      return {
        ...state,
        canvases: [...state.canvases, canvas],
        activeCanvasId: canvas.id,
        selectedItemIds: [],
      };
    }

    case 'canvas/duplicate': {
      const index = state.canvases.findIndex((c) => c.id === action.sourceId);
      const source = state.canvases[index];
      if (!source || state.canvases.some((c) => c.id === action.canvas.id)) return state;
      const canvases = [...state.canvases];
      const name = nextCopyName(
        source.name,
        state.canvases.map((c) => c.name),
      );
      canvases.splice(index + 1, 0, { ...action.canvas, name });
      return { ...state, canvases, activeCanvasId: action.canvas.id, selectedItemIds: [] };
    }

    case 'canvas/remove': {
      // The last remaining canvas cannot be removed
      if (state.canvases.length <= 1) return state;
      const index = state.canvases.findIndex((c) => c.id === action.id);
      if (index === -1) return state;
      const canvases = state.canvases.filter((c) => c.id !== action.id);
      let removed: ProjectState = { ...state, canvases };
      if (state.activeCanvasId === action.id) {
        const next = canvases[Math.min(index, canvases.length - 1)];
        removed = { ...removed, activeCanvasId: next ? next.id : state.activeCanvasId, selectedItemIds: [] };
      }
      return recorded(state, removed, (id) => captureCanvasDeletion(id, state, removed, action.checked));
    }

    case 'canvas/rename':
      return {
        ...state,
        canvases: state.canvases.map((c) => (c.id === action.id ? { ...c, name: action.name } : c)),
      };

    case 'canvas/select':
      if (!state.canvases.some((c) => c.id === action.id)) return state;
      return { ...state, activeCanvasId: action.id, selectedItemIds: [] };

    case 'canvas/addItem': {
      const canvas = getActiveCanvas(state);
      if (!canvas) return state;
      // Each screen can be placed on a canvas only once: select the existing instance instead
      const existing = canvas.items.find((i) => i.patternId === action.patternId);
      if (existing) return { ...state, selectedItemIds: [existing.id] };
      if (!state.patterns.some((p) => p.id === action.patternId)) return state;

      const position =
        action.position ?? getNextItemPosition(getItemRects(canvas.items, state.patterns).map((r) => r.rect));
      const item: CanvasItem = {
        id: action.itemId,
        patternId: action.patternId,
        x: Math.round(position.x),
        y: Math.round(position.y),
      };
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({ ...c, items: [...c.items, item] })),
        selectedItemIds: [item.id],
      };
    }

    case 'canvas/addItems': {
      const canvas = getActiveCanvas(state);
      if (!canvas) return state;
      const taken = new Set(canvas.items.map((i) => i.patternId));
      const added: CanvasItem[] = [];
      for (const entry of action.entries) {
        if (taken.has(entry.patternId) || !state.patterns.some((p) => p.id === entry.patternId)) continue;
        taken.add(entry.patternId);
        added.push({ id: entry.itemId, patternId: entry.patternId, x: Math.round(entry.x), y: Math.round(entry.y) });
      }
      if (added.length === 0) return state;
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({ ...c, items: [...c.items, ...added] })),
        selectedItemIds: added.map((i) => i.id),
      };
    }

    case 'canvas/moveItem':
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({
          ...c,
          items: c.items.map((i) =>
            i.id === action.itemId ? { ...i, x: Math.round(action.x), y: Math.round(action.y) } : i,
          ),
        })),
      };

    case 'canvas/moveItems': {
      if (action.itemIds.length === 0) return state;
      const ids = new Set(action.itemIds);
      const dx = Math.round(action.dx);
      const dy = Math.round(action.dy);
      if (dx === 0 && dy === 0) return state;
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({
          ...c,
          items: c.items.map((i) => (ids.has(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)),
        })),
      };
    }

    case 'canvas/removeItem':
      return projectReducer(state, { type: 'canvas/removeItems', itemIds: [action.itemId] });

    case 'canvas/removeItems': {
      const ids = new Set(action.itemIds);
      const removed: ProjectState = {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({ ...c, items: c.items.filter((i) => !ids.has(i.id)) })),
        selectedItemIds: state.selectedItemIds.filter((id) => !ids.has(id)),
      };
      return recorded(state, removed, (id) => captureItemsDeletion(id, state, removed));
    }

    case 'canvas/selectItem':
      return { ...state, selectedItemIds: filterToCanvas(getActiveCanvas(state), action.itemId ? [action.itemId] : []) };

    case 'canvas/setSelection':
      return { ...state, selectedItemIds: filterToCanvas(getActiveCanvas(state), action.itemIds) };

    case 'canvas/toggleSelection': {
      const ids = state.selectedItemIds.includes(action.itemId)
        ? state.selectedItemIds.filter((id) => id !== action.itemId)
        : [...state.selectedItemIds, action.itemId];
      return { ...state, selectedItemIds: filterToCanvas(getActiveCanvas(state), ids) };
    }

    case 'canvas/selectAll': {
      const canvas = getActiveCanvas(state);
      return { ...state, selectedItemIds: canvas ? canvas.items.map((i) => i.id) : [] };
    }

    case 'group/create':
      return withLayout(state, createGroup(getLayout(state), action.groupId, action.name, action.screenIds));

    case 'group/rename':
      return withLayout(state, renameGroup(getLayout(state), action.id, action.name));

    case 'group/toggle':
      return withLayout(state, setGroupCollapsed(getLayout(state), action.id, action.collapsed));

    case 'group/ungroup':
      return withLayout(state, ungroup(getLayout(state), action.id));

    case 'group/move':
      return withLayout(state, moveGroup(getLayout(state), action.id, action.target));

    case 'screens/move':
      return withLayout(state, moveScreens(getLayout(state), action.screenIds, action.target));

    case 'project/rename':
      return { ...state, projectName: action.name };

    case 'project/saved':
      return { ...state, savedKey: action.key, ...(action.file && { file: action.file }) };

    case 'project/checked': {
      // A save or another file since the check was started
      if (state.file !== action.file) return state;
      const outdated = action.same ? undefined : action.file;
      return state.outdated === outdated && !state.unchecked ? state : { ...state, outdated, unchecked: undefined };
    }

    case 'project/replace': {
      const { project } = action;
      const replaced = applyNormalizedLayout(
        {
          ...state,
          projectName: project.name,
          activeId: project.activePatternId,
          canvases: project.canvases,
          activeCanvasId: project.activeCanvasId,
          selectedItemIds: [],
          ...ensureSurfaces(project.surfaces, project.activeSurfaceId),
          cover: project.cover,
          customPages: project.customPages,
          // The undo record belongs to the project that is being closed
          lastDeletion: null,
          // As does its file: the new project has the one it came from, or none
          file: action.file,
        },
        { groups: project.screenGroups, order: project.screenOrder },
        project.patterns,
      );
      // Of the state, not of the file: what was repaired while loading is not a change of the user
      return { ...replaced, savedKey: contentKey(getContent(replaced)) };
    }

    case 'project/append':
      return applyNormalizedLayout(
        {
          ...state,
          canvases: [...state.canvases, ...action.canvases],
          surfaces: [...state.surfaces, ...action.surfaces],
          customPages: [...state.customPages, ...action.customPages].slice(
            0,
            Math.max(state.customPages.length, MAX_CUSTOM_PAGES),
          ),
          cover: state.cover.pictures.length === 0 && action.cover.pictures.length > 0 ? action.cover : state.cover,
        },
        {
          groups: [...state.screenGroups, ...action.screenGroups],
          order: [...state.screenOrder, ...action.screenOrder],
        },
        [...state.patterns, ...action.patterns],
      );

    default: {
      // Pattern actions are delegated to the patterns reducer
      const next = patternsReducer({ patterns: state.patterns, activeId: state.activeId }, action);
      const updated = { ...state, patterns: next.patterns, activeId: next.activeId };

      // Keep the list layout in step with added and duplicated screens
      const grew = next.patterns.length > state.patterns.length;
      switch (action.type) {
        case 'add':
          // A new screen goes right after the active one (inside its group)
          return grew
            ? withLayout(updated, addScreenToLayout(getLayout(state), action.pattern.id, state.activeId))
            : updated;
        case 'duplicate':
          return grew
            ? withLayout(updated, addScreenToLayout(getLayout(state), action.pattern.id, action.sourceId))
            : updated;
        default:
          return updated;
      }
    }
  }
}
