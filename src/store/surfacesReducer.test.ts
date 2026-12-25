import { describe, expect, it } from 'vitest';
import { createCablingSetup } from '../lib/cabling/defaults';
import { createDefaultCover } from '../lib/customPages';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import { describeDeletion } from '../lib/deletion';
import { EMPTY_HISTORY } from '../lib/history';
import type { ProjectData } from '../types/project';
import { projectReducer, type ProjectAction, type ProjectState } from './projectReducer';

const surface = (id: string) => createDefaultSurface({ id, name: id.toUpperCase() });

function setup(...ids: string[]): ProjectState {
  const pattern = createDefaultPattern({ id: 'p1' });
  return {
    projectName: 'Test',
    patterns: [pattern],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: 'p1' }],
    activeId: 'p1',
    canvases: [{ id: 'c1', name: 'Canvas 1', items: [] }],
    activeCanvasId: 'c1',
    selectedItemIds: [],
    surfaces: ids.map(surface),
    activeSurfaceId: ids[0] ?? '',
    outputMaps: [], cabling: createCablingSetup(),
    activeOutputMapId: '',
    selectedSliceIds: [],
    cover: createDefaultCover(),
    customPages: [],
    lastDeletion: null,
    deletionCount: 0,
    savedKey: null,
    history: EMPTY_HISTORY,
  };
}

const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const names = (state: ProjectState) => state.surfaces.map((s) => s.name);
const remove = (...ids: string[]): ProjectAction => ({ type: 'surfaces/remove', ids });
const undo = (state: ProjectState) => run(state, { type: 'history/undo' });

describe('surface actions', () => {
  it('adds with the first free number and makes the new one active', () => {
    const add = (id: string): ProjectAction => ({ type: 'surfaces/add', surface: createDefaultSurface({ id }), autoName: true });
    const s = run(setup('a'), add('x'), add('y'));
    expect(names(s)).toEqual(['A', 'SURFACE 1', 'SURFACE 2']);
    expect(s.activeSurfaceId).toBe('y');
  });

  it('duplicates one or several right after their sources, with unique names', () => {
    const one = run(setup('a', 'b'), { type: 'surfaces/duplicate', copies: [{ sourceId: 'a', id: 'a2' }] });
    expect(names(one)).toEqual(['A', 'A COPY', 'B']);
    const many = run(one, {
      type: 'surfaces/duplicate',
      copies: [
        { sourceId: 'a', id: 'a3' },
        { sourceId: 'b', id: 'b2' },
        { sourceId: 'ghost', id: 'g' },
      ],
    });
    expect(names(many)).toEqual(['A', 'A COPY 2', 'A COPY', 'B', 'B COPY']);
    expect(many.activeSurfaceId).toBe('b2');
  });

  it('does not share the projector names with the copy', () => {
    const start = run(setup('a'), { type: 'surfaces/update', id: 'a', patch: { projectorNames: { 0: 'L' } } });
    const s = run(start, { type: 'surfaces/duplicate', copies: [{ sourceId: 'a', id: 'a2' }] });
    expect(s.surfaces[1]?.projectorNames).toEqual({ 0: 'L' });
    expect(s.surfaces[1]?.projectorNames).not.toBe(s.surfaces[0]?.projectorNames);
  });

  it('updates and selects', () => {
    const s = run(setup('a', 'b'), { type: 'surfaces/update', id: 'b', patch: { name: 'New', widthM: 3 } });
    expect(s.surfaces[1]).toMatchObject({ id: 'b', name: 'New', widthM: 3 });
    expect(run(s, { type: 'surfaces/select', id: 'b' }).activeSurfaceId).toBe('b');
    expect(run(s, { type: 'surfaces/select', id: 'ghost' })).toBe(s);
  });

  it('never removes the last surface', () => {
    const single = setup('a');
    expect(run(single, remove('a'))).toBe(single);
    const s = run(setup('a', 'b', 'c'), remove('a', 'b', 'c'));
    expect(names(s)).toEqual(['C']);
    expect(s.activeSurfaceId).toBe('c');
  });
});

describe('undo of deleted surfaces', () => {
  it('puts them back in place with the active one', () => {
    const before = run(setup('a', 'b', 'c', 'd'), { type: 'surfaces/select', id: 'c' });
    const removed = run(before, remove('b', 'c'));
    expect(removed.activeSurfaceId).toBe('d');
    const edited = run(removed, { type: 'surfaces/update', id: 'd', patch: { name: 'Edited' } });
    // The later edit is taken back first
    expect(names(undo(edited))).toEqual(['A', 'D']);
    const restored = undo(undo(edited));
    expect(names(restored)).toEqual(['A', 'B', 'C', 'D']);
    expect(restored.activeSurfaceId).toBe('c');
    expect(restored.lastDeletion).toBeNull();
    // Nothing else is touched
    expect(restored.patterns).toBe(before.patterns);
    expect(restored.activeId).toBe('p1');
  });

  it('keeps the list selection for the undo and describes the deletion', () => {
    const selection = { selected: ['a', 'b'], anchorId: 'b' };
    const one = run(setup('a', 'b', 'c'), remove('b'));
    expect(one.lastDeletion && describeDeletion(one.lastDeletion)).toEqual({ before: 'Deleted "', name: 'B', after: '"' });
    const two = run(setup('a', 'b', 'c'), { type: 'surfaces/remove', ids: ['a', 'b'], listSelection: selection });
    expect(two.lastDeletion && describeDeletion(two.lastDeletion).before).toBe('Deleted 2 surfaces');
    expect(two.lastDeletion?.kind === 'surfaces' && two.lastDeletion.listSelection).toEqual(selection);
  });
});

describe('surfaces of an imported project', () => {
  const project = (surfaces: ProjectState['surfaces'], activeSurfaceId: string): ProjectData => {
    const s = setup();
    return {
      name: 'In',
      patterns: s.patterns,
      screenGroups: [],
      screenOrder: s.screenOrder,
      canvases: s.canvases,
      activePatternId: 'p1',
      activeCanvasId: 'c1',
      surfaces,
      activeSurfaceId,
      outputMaps: [], cabling: createCablingSetup(),
      activeOutputMapId: '',
      cover: createDefaultCover(),
      customPages: [],
    };
  };

  it('takes them on replace, and adds a default one for a file without any', () => {
    const s = run(setup('a'), { type: 'project/replace', project: project([surface('x'), surface('y')], 'y') });
    expect([names(s), s.activeSurfaceId]).toEqual([['X', 'Y'], 'y']);
    const old = run(setup('a'), { type: 'project/replace', project: project([], '') });
    expect(names(old)).toEqual(['SURFACE 1']);
    expect(old.activeSurfaceId).toBe(old.surfaces[0]?.id);
  });

  it('appends them without changing the active one', () => {
    const s = run(setup('a'), {
      type: 'project/append',
      patterns: [],
      screenGroups: [],
      screenOrder: [],
      canvases: [],
      surfaces: [surface('x')],
      outputMaps: [], cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: [],
    });
    expect([names(s), s.activeSurfaceId]).toEqual([['A', 'X'], 'a']);
  });
});
