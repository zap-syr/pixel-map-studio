import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from '../lib/defaults';
import type { CanvasProject } from '../types/canvas';
import { projectReducer, type ProjectState } from './projectReducer';

function setup(): { state: ProjectState; aId: string; bId: string } {
  const a = createDefaultPattern({ screenName: 'A', cols: 2, rows: 1, panelResX: 100, panelResY: 100 });
  const b = createDefaultPattern({ screenName: 'B', cols: 1, rows: 1, panelResX: 50, panelResY: 100 });
  const canvas: CanvasProject = { id: 'c1', name: 'Canvas 1', items: [] };
  return {
    state: { patterns: [a, b], activeId: a.id, canvases: [canvas], activeCanvasId: 'c1', selectedItemId: null },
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
    expect(s.selectedItemId).toBe('i2');
  });

  it('does not add the same screen twice, it selects the existing instance', () => {
    const { state, aId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/selectItem', itemId: null });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: aId });
    expect(s.canvases[0]?.items).toHaveLength(1);
    expect(s.selectedItemId).toBe('i1');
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
    expect(s.selectedItemId).toBeNull();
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

describe('projectReducer: applyOffsets', () => {
  it('writes TL labels relative to the canvas bounds into the patterns', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId, position: { x: 100, y: 50 } });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId, position: { x: 300, y: 50 } });
    s = projectReducer(s, { type: 'canvas/applyOffsets' });
    expect(s.patterns.map((p) => p.topLeftOffset)).toEqual(['TL:0,0', 'TL:200,0']);
  });
});
