import { useMemo, useReducer, type ReactNode } from 'react';
import { createDefaultPattern } from '../lib/defaults';
import type { CanvasProject } from '../types/canvas';
import { CanvasesContext, type CanvasesContextValue } from './CanvasesContext';
import { PatternsContext, type PatternsContextValue } from './PatternsContext';
import { projectReducer, type ProjectState } from './projectReducer';

function createCanvas(index: number): CanvasProject {
  return { id: crypto.randomUUID(), name: `Canvas ${index}`, items: [] };
}

function createInitialState(): ProjectState {
  const pattern = createDefaultPattern();
  const canvas = createCanvas(1);
  return {
    patterns: [pattern],
    activeId: pattern.id,
    canvases: [canvas],
    activeCanvasId: canvas.id,
    selectedItemIds: [],
  };
}

/** Holds the whole project state: patterns (generator) and canvases (interactive canvas). */
export function ProjectProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(projectReducer, undefined, createInitialState);

  const patternsValue = useMemo<PatternsContextValue>(() => {
    const activePattern = state.patterns.find((p) => p.id === state.activeId) ?? state.patterns[0];
    if (!activePattern) throw new Error('Pattern list cannot be empty');

    return {
      patterns: state.patterns,
      activePattern,
      addPattern: () =>
        dispatch({
          type: 'add',
          pattern: createDefaultPattern({ screenName: `SCREEN ${state.patterns.length + 1}` }),
        }),
      duplicatePattern: (id) => {
        const source = state.patterns.find((p) => p.id === id);
        if (!source) return;
        dispatch({
          type: 'duplicate',
          sourceId: id,
          pattern: { ...source, id: crypto.randomUUID(), screenName: `${source.screenName} COPY` },
        });
      },
      removePattern: (id) => dispatch({ type: 'remove', id }),
      updatePattern: (id, patch) => dispatch({ type: 'update', id, patch }),
      selectPattern: (id) => dispatch({ type: 'select', id }),
      togglePanel: (id, row, col, removed) => dispatch({ type: 'togglePanel', id, row, col, removed }),
    };
  }, [state.patterns, state.activeId]);

  const canvasesValue = useMemo<CanvasesContextValue>(() => {
    const activeCanvas = state.canvases.find((c) => c.id === state.activeCanvasId) ?? state.canvases[0];
    if (!activeCanvas) throw new Error('Canvas list cannot be empty');

    return {
      canvases: state.canvases,
      activeCanvas,
      selectedItemIds: state.selectedItemIds,
      addCanvas: () => dispatch({ type: 'canvas/add', canvas: createCanvas(state.canvases.length + 1) }),
      removeCanvas: (id) => dispatch({ type: 'canvas/remove', id }),
      renameCanvas: (id, name) => dispatch({ type: 'canvas/rename', id, name }),
      selectCanvas: (id) => dispatch({ type: 'canvas/select', id }),
      addItem: (patternId, position) =>
        dispatch({ type: 'canvas/addItem', itemId: crypto.randomUUID(), patternId, position }),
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

  return (
    <PatternsContext.Provider value={patternsValue}>
      <CanvasesContext.Provider value={canvasesValue}>{children}</CanvasesContext.Provider>
    </PatternsContext.Provider>
  );
}
