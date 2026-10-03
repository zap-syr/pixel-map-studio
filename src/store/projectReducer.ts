import { getItemRects, getNextItemPosition } from '../lib/canvasCalc';
import type { CanvasItem, CanvasProject } from '../types/canvas';
import { patternsReducer, type PatternsAction } from './patternsReducer';
import type { PatternConfig } from '../types/pattern';
import type { ProjectData } from '../types/project';

export interface ProjectState {
  projectName: string;
  patterns: PatternConfig[];
  activeId: string;
  canvases: CanvasProject[];
  activeCanvasId: string;
  /** Ids of the selected items of the active canvas. */
  selectedItemIds: string[];
}

export type CanvasAction =
  | { type: 'canvas/add'; canvas: CanvasProject }
  | { type: 'canvas/remove'; id: string }
  | { type: 'canvas/rename'; id: string; name: string }
  | { type: 'canvas/select'; id: string }
  /** Places a screen on the active canvas; without a position it is docked to the right of the others. */
  | { type: 'canvas/addItem'; itemId: string; patternId: string; position?: { x: number; y: number } }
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

export type ProjectIoAction =
  | { type: 'project/rename'; name: string }
  /** Replaces the whole project (import in "Replace" mode). */
  | { type: 'project/replace'; project: ProjectData }
  /** Appends imported screens and canvases (their ids must already be unique). */
  | { type: 'project/append'; patterns: PatternConfig[]; canvases: CanvasProject[] };

export type ProjectAction = PatternsAction | CanvasAction | ProjectIoAction;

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

export function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'canvas/add':
      return {
        ...state,
        canvases: [...state.canvases, action.canvas],
        activeCanvasId: action.canvas.id,
        selectedItemIds: [],
      };

    case 'canvas/remove': {
      // The last remaining canvas cannot be removed
      if (state.canvases.length <= 1) return state;
      const index = state.canvases.findIndex((c) => c.id === action.id);
      if (index === -1) return state;
      const canvases = state.canvases.filter((c) => c.id !== action.id);
      if (state.activeCanvasId !== action.id) return { ...state, canvases };
      const next = canvases[Math.min(index, canvases.length - 1)];
      return { ...state, canvases, activeCanvasId: next ? next.id : state.activeCanvasId, selectedItemIds: [] };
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
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({ ...c, items: c.items.filter((i) => !ids.has(i.id)) })),
        selectedItemIds: state.selectedItemIds.filter((id) => !ids.has(id)),
      };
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

    case 'project/rename':
      return { ...state, projectName: action.name };

    case 'project/replace':
      return {
        projectName: action.project.name,
        patterns: action.project.patterns,
        activeId: action.project.activePatternId,
        canvases: action.project.canvases,
        activeCanvasId: action.project.activeCanvasId,
        selectedItemIds: [],
      };

    case 'project/append':
      return {
        ...state,
        patterns: [...state.patterns, ...action.patterns],
        canvases: [...state.canvases, ...action.canvases],
      };

    default: {
      // Pattern actions are delegated to the patterns reducer
      const next = patternsReducer({ patterns: state.patterns, activeId: state.activeId }, action);
      let canvases = state.canvases;
      let selectedItemIds = state.selectedItemIds;
      if (next.patterns.length < state.patterns.length) {
        // A pattern was deleted: remove its instances from all canvases and prune the selection
        canvases = pruneItems(state.canvases, next.patterns);
        const active = canvases.find((c) => c.id === state.activeCanvasId);
        selectedItemIds = filterToCanvas(active, selectedItemIds);
      }
      return { ...state, patterns: next.patterns, activeId: next.activeId, canvases, selectedItemIds };
    }
  }
}
