import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from '../lib/defaults';
import type { CanvasProject } from '../types/canvas';
import { projectReducer, type ProjectState } from './projectReducer';

function setup(): { state: ProjectState; aId: string; bId: string } {
  const a = createDefaultPattern({ screenName: 'A', cols: 2, rows: 1, panelResX: 100, panelResY: 100 });
  const b = createDefaultPattern({ screenName: 'B', cols: 1, rows: 1, panelResX: 50, panelResY: 100 });
  const canvas: CanvasProject = { id: 'c1', name: 'Canvas 1', items: [] };
  return {
    state: { projectName: 'Test', patterns: [a, b], activeId: a.id, canvases: [canvas], activeCanvasId: 'c1', selectedItemIds: [] },
    aId: a.id,
    bId: b.id,
  };
}

describe('projectReducer: canvas items', () => {
  it('docks new screens to the right of the previous ones and selects them', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId });
    expect(s.canvases[0]?.items.map((i) => [i.x, i.y])).toEqual([[0, 0], [200, 0]]);
    expect(s.selectedItemIds).toEqual(['i2']);
  });

  it('does not add the same screen twice, it selects the existing instance', () => {
    const { state, aId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/selectItem', itemId: null });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: aId });
    expect(s.canvases[0]?.items).toHaveLength(1);
    expect(s.selectedItemIds).toEqual(['i1']);
  });

  it('rounds coordinates to integer pixels when moving', () => {
    const { state, aId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/moveItem', itemId: 'i1', x: 10.6, y: -3.2 });
    expect(s.canvases[0]?.items[0]).toMatchObject({ x: 11, y: -3 });
  });
});

describe('projectReducer: pattern deletion', () => {
  it('removes the deleted pattern from all canvases and clears its selection', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId });
    s = projectReducer(s, { type: 'remove', id: bId });
    expect(s.canvases[0]?.items.map((i) => i.id)).toEqual(['i1']);
    expect(s.selectedItemIds).toEqual([]);
  });
});

describe('projectReducer: project import', () => {
  it('replaces the whole project and clears the selection', () => {
    const { state, aId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    const imported = createDefaultPattern({ id: 'x', screenName: 'X' });
    s = projectReducer(s, {
      type: 'project/replace',
      project: {
        name: 'Imported',
        patterns: [imported],
        canvases: [{ id: 'cx', name: 'CX', items: [] }],
        activePatternId: 'x',
        activeCanvasId: 'cx',
      },
    });
    expect(s.patterns.map((p) => p.id)).toEqual(['x']);
    expect(s.projectName).toBe('Imported');
    expect(s.activeId).toBe('x');
    expect(s.activeCanvasId).toBe('cx');
    expect(s.selectedItemIds).toEqual([]);
  });

  it('appends screens and canvases without changing the active ones', () => {
    const { state } = setup();
    const extra = createDefaultPattern({ id: 'x' });
    const s = projectReducer(state, {
      type: 'project/append',
      patterns: [extra],
      canvases: [{ id: 'cx', name: 'CX', items: [] }],
    });
    expect(s.patterns).toHaveLength(3);
    expect(s.canvases.map((c) => c.id)).toEqual(['c1', 'cx']);
    expect(s.activeCanvasId).toBe('c1');
    expect(s.activeId).toBe(state.activeId);
  });
});

describe('projectReducer: removed panels', () => {
  it('toggles panels of the right pattern only', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'togglePanel', id: aId, row: 1, col: 2 });
    expect(s.patterns.find((p) => p.id === aId)?.removedPanels).toEqual(['1,2']);
    expect(s.patterns.find((p) => p.id === bId)?.removedPanels).toEqual([]);
    s = projectReducer(s, { type: 'togglePanel', id: aId, row: 1, col: 2 });
    expect(s.patterns.find((p) => p.id === aId)?.removedPanels).toEqual([]);
  });

  it('forgets removed panels outside the grid when it shrinks', () => {
    const { state, aId } = setup(); // A is 2 x 1
    let s = projectReducer(state, { type: 'togglePanel', id: aId, row: 1, col: 1, removed: true });
    s = projectReducer(s, { type: 'togglePanel', id: aId, row: 1, col: 2, removed: true });
    s = projectReducer(s, { type: 'update', id: aId, patch: { cols: 1 } });
    expect(s.patterns.find((p) => p.id === aId)?.removedPanels).toEqual(['1,1']);
  });
});

describe('projectReducer: multi-selection', () => {
  function withTwoItems() {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId });
    return s;
  }

  it('replaces the selection and ignores unknown ids and duplicates', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/setSelection', itemIds: ['i1', 'i1', 'nope'] });
    expect(s.selectedItemIds).toEqual(['i1']);
  });

  it('toggles items in and out of the selection', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/selectItem', itemId: 'i1' });
    s = projectReducer(s, { type: 'canvas/toggleSelection', itemId: 'i2' });
    expect(s.selectedItemIds).toEqual(['i1', 'i2']);
    s = projectReducer(s, { type: 'canvas/toggleSelection', itemId: 'i1' });
    expect(s.selectedItemIds).toEqual(['i2']);
  });

  it('selects all items of the active canvas', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/selectItem', itemId: null });
    s = projectReducer(s, { type: 'canvas/selectAll' });
    expect(s.selectedItemIds).toEqual(['i1', 'i2']);
  });

  it('moves several items by one delta and rounds it', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/moveItems', itemIds: ['i1', 'i2'], dx: 10.4, dy: -5.6 });
    expect(s.canvases[0]?.items.map((i) => [i.x, i.y])).toEqual([[10, -6], [210, -6]]);
  });

  it('moves only the listed items', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/moveItems', itemIds: ['i2'], dx: 5, dy: 0 });
    expect(s.canvases[0]?.items.map((i) => i.x)).toEqual([0, 205]);
  });

  it('removes several items and prunes them from the selection', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/selectAll' });
    s = projectReducer(s, { type: 'canvas/removeItems', itemIds: ['i1'] });
    expect(s.canvases[0]?.items.map((i) => i.id)).toEqual(['i2']);
    expect(s.selectedItemIds).toEqual(['i2']);
  });

  it('clears the selection when another canvas is opened', () => {
    let s = withTwoItems();
    s = projectReducer(s, { type: 'canvas/selectAll' });
    s = projectReducer(s, { type: 'canvas/add', canvas: { id: 'c2', name: 'Canvas 2', items: [] } });
    expect(s.selectedItemIds).toEqual([]);
    s = projectReducer(s, { type: 'canvas/select', id: 'c1' });
    expect(s.selectedItemIds).toEqual([]);
  });
});

describe('projectReducer: canvases', () => {
  it('does not remove the last canvas', () => {
    const { state } = setup();
    expect(projectReducer(state, { type: 'canvas/remove', id: 'c1' })).toBe(state);
  });

  it('activates a neighbor after removing the active canvas', () => {
    const { state } = setup();
    let s = projectReducer(state, { type: 'canvas/add', canvas: { id: 'c2', name: 'Canvas 2', items: [] } });
    expect(s.activeCanvasId).toBe('c2');
    s = projectReducer(s, { type: 'canvas/remove', id: 'c2' });
    expect(s.activeCanvasId).toBe('c1');
  });
});
