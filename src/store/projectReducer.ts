import { getBounds, getItemRects, getNextItemPosition, getOffsetLabel } from '../lib/canvasCalc';
import type { CanvasItem, CanvasProject } from '../types/canvas';
import { patternsReducer, type PatternsAction } from './patternsReducer';
import type { PatternConfig } from '../types/pattern';

export interface ProjectState {
  patterns: PatternConfig[];
  activeId: string;
  canvases: CanvasProject[];
  activeCanvasId: string;
  selectedItemId: string | null;
}

export type CanvasAction =
  | { type: 'canvas/add'; canvas: CanvasProject }
  | { type: 'canvas/remove'; id: string }
  | { type: 'canvas/rename'; id: string; name: string }
  | { type: 'canvas/select'; id: string }
  /** Places a screen on the active canvas; without a position it is docked to the right of the others. */
  | { type: 'canvas/addItem'; itemId: string; patternId: string; position?: { x: number; y: number } }
  | { type: 'canvas/moveItem'; itemId: string; x: number; y: number }
  | { type: 'canvas/removeItem'; itemId: string }
  | { type: 'canvas/selectItem'; itemId: string | null }
  /** Writes the computed "TL:x,y" labels of the active canvas into the patterns. */
  | { type: 'canvas/applyOffsets' };

export type ProjectAction = PatternsAction | CanvasAction;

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

export function projectReducer(state: ProjectState, action: ProjectAction): ProjectState {
  switch (action.type) {
    case 'canvas/add':
      return {
        ...state,
        canvases: [...state.canvases, action.canvas],
        activeCanvasId: action.canvas.id,
        selectedItemId: null,
      };

    case 'canvas/remove': {
      // The last remaining canvas cannot be removed
      if (state.canvases.length <= 1) return state;
      const index = state.canvases.findIndex((c) => c.id === action.id);
      if (index === -1) return state;
      const canvases = state.canvases.filter((c) => c.id !== action.id);
      if (state.activeCanvasId !== action.id) return { ...state, canvases };
      const next = canvases[Math.min(index, canvases.length - 1)];
      return { ...state, canvases, activeCanvasId: next ? next.id : state.activeCanvasId, selectedItemId: null };
    }

    case 'canvas/rename':
      return {
        ...state,
        canvases: state.canvases.map((c) => (c.id === action.id ? { ...c, name: action.name } : c)),
      };

    case 'canvas/select':
      if (!state.canvases.some((c) => c.id === action.id)) return state;
      return { ...state, activeCanvasId: action.id, selectedItemId: null };

    case 'canvas/addItem': {
      const canvas = getActiveCanvas(state);
      if (!canvas) return state;
      // Each screen can be placed on a canvas only once: select the existing instance instead
      const existing = canvas.items.find((i) => i.patternId === action.patternId);
      if (existing) return { ...state, selectedItemId: existing.id };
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
        selectedItemId: item.id,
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

    case 'canvas/removeItem':
      return {
        ...state,
        canvases: mapActiveCanvas(state, (c) => ({ ...c, items: c.items.filter((i) => i.id !== action.itemId) })),
        selectedItemId: state.selectedItemId === action.itemId ? null : state.selectedItemId,
      };

    case 'canvas/selectItem':
      return { ...state, selectedItemId: action.itemId };

    case 'canvas/applyOffsets': {
      const canvas = getActiveCanvas(state);
      if (!canvas) return state;
      const itemRects = getItemRects(canvas.items, state.patterns);
      const bounds = getBounds(itemRects.map((r) => r.rect));
      if (!bounds) return state;
      const labels = new Map(itemRects.map(({ item, rect }) => [item.patternId, getOffsetLabel(rect, bounds)]));
      return {
        ...state,
        patterns: state.patterns.map((p) => {
          const label = labels.get(p.id);
          return label ? { ...p, topLeftOffset: label } : p;
        }),
      };
    }

    default: {
      // Pattern actions are delegated to the patterns reducer
      const next = patternsReducer({ patterns: state.patterns, activeId: state.activeId }, action);
      let canvases = state.canvases;
      let selectedItemId = state.selectedItemId;
      if (next.patterns.length < state.patterns.length) {
        // A pattern was deleted: remove its instances from all canvases
        canvases = pruneItems(state.canvases, next.patterns);
        const stillExists = canvases.some((c) => c.items.some((i) => i.id === selectedItemId));
        if (!stillExists) selectedItemId = null;
      }
      return { ...state, patterns: next.patterns, activeId: next.activeId, canvases, selectedItemId };
    }
  }
}
