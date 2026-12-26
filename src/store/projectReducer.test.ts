import { describe, expect, it } from 'vitest';
import { createCablingSetup } from '../lib/cabling/defaults';
import { createDefaultCover } from '../lib/customPages';
import { createDefaultPattern } from '../lib/defaults';
import { EMPTY_HISTORY } from '../lib/history';
import type { CanvasProject } from '../types/canvas';
import { projectReducer, type ProjectState } from './projectReducer';

function setup(): { state: ProjectState; aId: string; bId: string } {
  const a = createDefaultPattern({ screenName: 'A', cols: 2, rows: 1, panelResX: 100, panelResY: 100 });
  const b = createDefaultPattern({ screenName: 'B', cols: 1, rows: 1, panelResX: 50, panelResY: 100 });
  const canvas: CanvasProject = { id: 'c1', name: 'Canvas 1', items: [] };
  return {
    state: {
      projectName: 'Test',
      patterns: [a, b],
      screenGroups: [],
      screenOrder: [{ type: 'screen', id: a.id }, { type: 'screen', id: b.id }],
      activeId: a.id,
      canvases: [canvas],
      activeCanvasId: 'c1',
      selectedItemIds: [],
      surfaces: [],
      activeSurfaceId: '',
      outputMaps: [], cabling: createCablingSetup(),
      activeOutputMapId: '',
      selectedSliceIds: [],
      cover: createDefaultCover(),
      customPages: [],
      lastDeletion: null,
      deletionCount: 0,
      savedKey: null,
      history: EMPTY_HISTORY,
    },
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
    s = projectReducer(s, { type: 'screens/remove', ids: [bId] });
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
        screenGroups: [],
        screenOrder: [{ type: 'screen', id: 'x' }],
        canvases: [{ id: 'cx', name: 'CX', items: [] }],
        activePatternId: 'x',
        activeCanvasId: 'cx',
        surfaces: [],
        activeSurfaceId: '',
        outputMaps: [], cabling: createCablingSetup(),
        activeOutputMapId: '',
        cover: createDefaultCover(),
        customPages: [],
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
      screenGroups: [],
      screenOrder: [{ type: 'screen', id: 'x' }],
      canvases: [{ id: 'cx', name: 'CX', items: [] }],
      surfaces: [],
      outputMaps: [], cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: [],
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

  it('prunes the removed panels sent along with the grid, so a grid that grows back keeps them', () => {
    const { state, aId } = setup();
    const removedPanels = ['1,2'];
    let s = projectReducer(state, { type: 'update', id: aId, patch: { cols: 1, removedPanels } });
    expect(s.patterns.find((p) => p.id === aId)?.removedPanels).toEqual([]);
    s = projectReducer(s, { type: 'update', id: aId, patch: { cols: 2, removedPanels } });
    expect(s.patterns.find((p) => p.id === aId)?.removedPanels).toEqual(['1,2']);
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
  it('numbers default screen and canvas names from the first free one, also for adds in a row', () => {
    const { state } = setup();
    const add = (s: typeof state, id: string) =>
      projectReducer(s, { type: 'add', pattern: createDefaultPattern({ id }), autoName: true });
    let s = add(add(state, 'n1'), 'n2');
    const names = () => s.patterns.map((p) => p.screenName);
    expect(names()).toContain('SCREEN 1');
    expect(names()).toContain('SCREEN 2');
    s = add(projectReducer(s, { type: 'screens/remove', ids: ['n1'] }), 'n3');
    expect(s.patterns.find((p) => p.id === 'n3')?.screenName).toBe('SCREEN 1');

    s = projectReducer(s, { type: 'canvas/add', canvas: { id: 'x1', name: '', items: [] }, autoName: true });
    s = projectReducer(s, { type: 'canvas/add', canvas: { id: 'x2', name: '', items: [] }, autoName: true });
    const canvasNames = s.canvases.map((c) => c.name);
    expect(new Set(canvasNames).size).toBe(canvasNames.length);
  });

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

  it('inserts a duplicate right after its source and makes it active', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId });
    s = projectReducer(s, { type: 'canvas/add', canvas: { id: 'c2', name: 'Canvas 2', items: [] } });
    s = projectReducer(s, { type: 'canvas/select', id: 'c1' });
    const source = s.canvases[0];
    if (!source) throw new Error('missing canvas');
    const copy: CanvasProject = {
      id: 'c3',
      name: 'Canvas 1 COPY',
      items: source.items.map((i) => ({ ...i, id: `${i.id}-copy` })),
    };
    s = projectReducer(s, { type: 'canvas/duplicate', sourceId: 'c1', canvas: copy });
    expect(s.canvases.map((c) => c.id)).toEqual(['c1', 'c3', 'c2']);
    expect(s.activeCanvasId).toBe('c3');
    expect(s.selectedItemIds).toEqual([]);
    expect(s.canvases[1]?.items.map((i) => [i.id, i.patternId, i.x, i.y])).toEqual([
      ['i1-copy', aId, 0, 0],
      ['i2-copy', bId, 200, 0],
    ]);
    // The source is untouched
    expect(s.canvases[0]?.items.map((i) => i.id)).toEqual(['i1', 'i2']);
  });

  it('numbers the names of repeated canvas duplicates, also of a copy', () => {
    const { state } = setup();
    let s = state;
    for (const [id, sourceId] of [['d1', 'c1'], ['d2', 'c1'], ['d3', 'd1']] as const) {
      s = projectReducer(s, { type: 'canvas/duplicate', sourceId, canvas: { id, name: 'ignored', items: [] } });
    }
    const nameOf = (id: string) => s.canvases.find((c) => c.id === id)?.name;
    expect([nameOf('d1'), nameOf('d2'), nameOf('d3')]).toEqual(['Canvas 1 COPY', 'Canvas 1 COPY 2', 'Canvas 1 COPY 3']);
  });

  it('numbers the names of screens duplicated one after another', () => {
    const { state, aId } = setup();
    const source = state.patterns.find((p) => p.id === aId);
    if (!source) throw new Error('missing screen');
    let s = projectReducer(state, { type: 'duplicate', sourceId: aId, pattern: { ...source, id: 'x1' } });
    s = projectReducer(s, { type: 'duplicate', sourceId: 'x1', pattern: { ...source, id: 'x2' } });
    const nameOf = (id: string) => s.patterns.find((p) => p.id === id)?.screenName;
    expect(nameOf('x1')).toBe(`${source.screenName} COPY`);
    expect(nameOf('x2')).toBe(`${source.screenName} COPY 2`);
  });

  it('ignores a duplicate of an unknown canvas or with a taken id', () => {
    const { state } = setup();
    const copy: CanvasProject = { id: 'c9', name: 'X', items: [] };
    expect(projectReducer(state, { type: 'canvas/duplicate', sourceId: 'nope', canvas: copy })).toBe(state);
    expect(projectReducer(state, { type: 'canvas/duplicate', sourceId: 'c1', canvas: { ...copy, id: 'c1' } })).toBe(state);
  });
});

describe('projectReducer: adding several screens', () => {
  it('places the screens at the given positions, rounded, and selects the added ones', () => {
    const { state, aId, bId } = setup();
    const s = projectReducer(state, {
      type: 'canvas/addItems',
      entries: [
        { itemId: 'i1', patternId: aId, x: 10.4, y: -5.6 },
        { itemId: 'i2', patternId: bId, x: 210, y: -6 },
      ],
    });
    expect(s.canvases[0]?.items.map((i) => [i.id, i.x, i.y])).toEqual([['i1', 10, -6], ['i2', 210, -6]]);
    expect(s.selectedItemIds).toEqual(['i1', 'i2']);
  });

  it('skips screens that are already placed, unknown or repeated', () => {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, {
      type: 'canvas/addItems',
      entries: [
        { itemId: 'i2', patternId: aId, x: 0, y: 0 },
        { itemId: 'i3', patternId: 'ghost', x: 0, y: 0 },
        { itemId: 'i4', patternId: bId, x: 300, y: 0 },
        { itemId: 'i5', patternId: bId, x: 400, y: 0 },
      ],
    });
    expect(s.canvases[0]?.items.map((i) => i.id)).toEqual(['i1', 'i4']);
    expect(s.selectedItemIds).toEqual(['i4']);
  });

  it('changes nothing when no screen can be added', () => {
    const { state, aId } = setup();
    const placed = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    expect(
      projectReducer(placed, { type: 'canvas/addItems', entries: [{ itemId: 'i2', patternId: aId, x: 0, y: 0 }] }),
    ).toBe(placed);
    expect(projectReducer(placed, { type: 'canvas/addItems', entries: [] })).toBe(placed);
  });
});

describe('projectReducer: screen groups and list order', () => {
  /** Four screens a, b, c, d in a flat list, named by the first letter. */
  function listSetup(): ProjectState {
    const make = (id: string) => createDefaultPattern({ id, screenName: id.toUpperCase() });
    const patterns = ['a', 'b', 'c', 'd'].map(make);
    return {
      projectName: 'Test',
      patterns,
      screenGroups: [],
      screenOrder: patterns.map((p) => ({ type: 'screen' as const, id: p.id })),
      activeId: 'a',
      canvases: [{ id: 'c1', name: 'Canvas 1', items: [] }],
      activeCanvasId: 'c1',
      selectedItemIds: [],
      surfaces: [],
      activeSurfaceId: '',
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

  const names = (s: ProjectState) => s.patterns.map((p) => p.id).join('');

  it('creates a group, takes the place of the first screen and keeps patterns in list order', () => {
    const s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'Group 1', screenIds: ['d', 'b'] });
    expect(s.screenGroups).toEqual([{ id: 'g1', name: 'Group 1', collapsed: false, screenIds: ['b', 'd'] }]);
    expect(s.screenOrder).toEqual([
      { type: 'screen', id: 'a' },
      { type: 'group', id: 'g1' },
      { type: 'screen', id: 'c' },
    ]);
    expect(names(s)).toBe('abdc');
  });

  it('renames, toggles collapsed and ungroups', () => {
    let s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'Group 1', screenIds: ['b', 'c'] });
    s = projectReducer(s, { type: 'group/rename', id: 'g1', name: 'Wings' });
    expect(s.screenGroups[0]?.name).toBe('Wings');
    s = projectReducer(s, { type: 'group/rename', id: 'g1', name: '  ' });
    expect(s.screenGroups[0]?.name).toBe('Wings');

    s = projectReducer(s, { type: 'group/toggle', id: 'g1' });
    expect(s.screenGroups[0]?.collapsed).toBe(true);
    s = projectReducer(s, { type: 'group/toggle', id: 'g1', collapsed: false });
    expect(s.screenGroups[0]?.collapsed).toBe(false);

    s = projectReducer(s, { type: 'group/ungroup', id: 'g1' });
    expect(s.screenGroups).toEqual([]);
    expect(s.screenOrder.map((e) => e.id).join('')).toBe('abcd');
    expect(names(s)).toBe('abcd');
  });

  it('moves screens into and out of groups and reorders them', () => {
    let s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'G', screenIds: ['b'] });
    s = projectReducer(s, { type: 'screens/move', screenIds: ['d'], target: { type: 'group', id: 'g1', mode: 'into' } });
    expect(s.screenGroups[0]?.screenIds).toEqual(['b', 'd']);
    expect(names(s)).toBe('abdc');

    s = projectReducer(s, { type: 'screens/move', screenIds: ['d'], target: { type: 'screen', id: 'a', mode: 'before' } });
    expect(s.screenGroups[0]?.screenIds).toEqual(['b']);
    expect(names(s)).toBe('dabc');

    s = projectReducer(s, { type: 'screens/move', screenIds: ['a'], target: { type: 'screen', id: 'b', mode: 'after' } });
    expect(s.screenGroups[0]?.screenIds).toEqual(['b', 'a']);
    expect(names(s)).toBe('dbac');
  });

  it('reorders groups', () => {
    let s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'G', screenIds: ['a', 'b'] });
    s = projectReducer(s, { type: 'group/move', id: 'g1', target: { type: 'screen', id: 'd', mode: 'after' } });
    expect(s.screenOrder).toEqual([
      { type: 'screen', id: 'c' },
      { type: 'screen', id: 'd' },
      { type: 'group', id: 'g1' },
    ]);
    expect(names(s)).toBe('cdab');
  });

  it('keeps the active screen and the canvases when the list is reordered', () => {
    let s = projectReducer(listSetup(), { type: 'canvas/addItem', itemId: 'i1', patternId: 'a' });
    s = projectReducer(s, { type: 'screens/move', screenIds: ['a'], target: { type: 'screen', id: 'd', mode: 'after' } });
    expect(s.activeId).toBe('a');
    expect(s.canvases[0]?.items).toHaveLength(1);
  });

  it('returns the same patterns array when nothing changes order', () => {
    const state = listSetup();
    const s = projectReducer(state, { type: 'group/rename', id: 'nope', name: 'X' });
    expect(s.patterns).toBe(state.patterns);
  });

  it('removing a screen prunes it from its group and keeps an empty group', () => {
    let s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'G', screenIds: ['b'] });
    s = projectReducer(s, { type: 'screens/remove', ids: ['b'] });
    expect(s.screenGroups).toEqual([{ id: 'g1', name: 'G', collapsed: false, screenIds: [] }]);
    expect(s.screenOrder).toContainEqual({ type: 'group', id: 'g1' });
    expect(names(s)).toBe('acd');
    // The neighbor in list order becomes active when the active screen is removed
    s = projectReducer(s, { type: 'screens/remove', ids: ['a'] });
    expect(s.activeId).toBe('c');
  });

  it('adds a new screen after the active one, inside its group, and duplicates next to the source', () => {
    let s = projectReducer(listSetup(), { type: 'group/create', groupId: 'g1', name: 'G', screenIds: ['b', 'c'] });
    s = projectReducer(s, { type: 'select', id: 'b' });
    s = projectReducer(s, { type: 'add', pattern: createDefaultPattern({ id: 'n' }) });
    expect(s.screenGroups[0]?.screenIds).toEqual(['b', 'n', 'c']);
    expect(names(s)).toBe('abncd');
    expect(s.activeId).toBe('n');

    s = projectReducer(s, { type: 'duplicate', sourceId: 'd', pattern: createDefaultPattern({ id: 'd2' }) });
    expect(names(s)).toBe('abncdd2');
    expect(s.screenOrder[s.screenOrder.length - 1]).toEqual({ type: 'screen', id: 'd2' });
  });

  it('replace restores the imported groups and order; append merges them', () => {
    const imported = ['x', 'y'].map((id) => createDefaultPattern({ id }));
    let s = projectReducer(listSetup(), {
      type: 'project/replace',
      project: {
        name: 'P',
        patterns: imported,
        screenGroups: [{ id: 'gx', name: 'GX', collapsed: true, screenIds: ['y'] }],
        screenOrder: [{ type: 'group', id: 'gx' }, { type: 'screen', id: 'x' }],
        canvases: [{ id: 'cx', name: 'CX', items: [] }],
        activePatternId: 'x',
        activeCanvasId: 'cx',
        surfaces: [],
        activeSurfaceId: '',
        outputMaps: [], cabling: createCablingSetup(),
        activeOutputMapId: '',
        cover: createDefaultCover(),
        customPages: [],
      },
    });
    expect(names(s)).toBe('yx');
    expect(s.screenGroups[0]?.collapsed).toBe(true);

    s = projectReducer(s, {
      type: 'project/append',
      patterns: [createDefaultPattern({ id: 'z' })],
      screenGroups: [{ id: 'gz', name: 'GZ', collapsed: false, screenIds: ['z'] }],
      screenOrder: [{ type: 'group', id: 'gz' }],
      canvases: [],
      surfaces: [],
      outputMaps: [], cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: [],
    });
    expect(names(s)).toBe('yxz');
    expect(s.screenGroups.map((g) => g.id)).toEqual(['gx', 'gz']);
    expect(s.screenOrder[s.screenOrder.length - 1]).toEqual({ type: 'group', id: 'gz' });
  });
});

describe('projectReducer: undo of a deletion', () => {
  function placed(): { state: ProjectState; aId: string; bId: string } {
    const { state, aId, bId } = setup();
    let s = projectReducer(state, { type: 'canvas/addItem', itemId: 'i1', patternId: aId });
    s = projectReducer(s, { type: 'canvas/addItem', itemId: 'i2', patternId: bId });
    return { state: s, aId, bId };
  }

  const undo = (s: ProjectState) => projectReducer(s, { type: 'history/undo' });

  it('removes several screens in one step, keeps the last one and undoes them together', () => {
    const { state, aId, bId } = placed();
    const removed = projectReducer(state, { type: 'screens/remove', ids: [aId, bId] });
    expect(removed.patterns.map((p) => p.id)).toEqual([bId]);
    expect(removed.lastDeletion).toMatchObject({ kind: 'screens', id: 1 });
    const restored = undo(removed);
    expect(restored.patterns).toEqual(state.patterns);
    expect(restored.canvases).toEqual(state.canvases);
    expect(restored.activeId).toBe(aId);
    expect(restored.lastDeletion).toBeNull();
  });

  it('records nothing and keeps the earlier record when nothing is removed', () => {
    const { state, aId } = placed();
    const removed = projectReducer(state, { type: 'screens/remove', ids: [aId] });
    expect(projectReducer(removed, { type: 'screens/remove', ids: ['nope'] })).toBe(removed);
    expect(projectReducer(removed, { type: 'canvas/removeItems', itemIds: ['nope'] })).toBe(removed);
    expect(projectReducer(removed, { type: 'canvas/remove', id: 'c1' })).toBe(removed);
  });

  it('offers the toast only for the newest step', () => {
    const { state, aId } = placed();
    let s = projectReducer(state, { type: 'canvas/removeItem', itemId: 'i2' });
    const first = s.lastDeletion?.id ?? -1;
    s = projectReducer(s, { type: 'screens/remove', ids: [aId] });
    expect(projectReducer(s, { type: 'history/undo', deletionId: first })).toBe(s);
    s = undo(s);
    expect(s.canvases[0]?.items.map((i) => i.id)).toEqual(['i1']);
    expect(s.lastDeletion).toBeNull();
    // Any other step closes it
    const renamed = projectReducer(projectReducer(state, { type: 'canvas/removeItem', itemId: 'i2' }), {
      type: 'canvas/rename',
      id: 'c1',
      name: 'Renamed',
    });
    expect(renamed.lastDeletion).toBeNull();
  });

  it('undoes a canvas removal and a removal from a canvas', () => {
    const { state } = placed();
    const two = projectReducer(state, { type: 'canvas/add', canvas: { id: 'c2', name: 'Two', items: [] } });
    const restored = undo(projectReducer(two, { type: 'canvas/remove', id: 'c2', checked: true }));
    expect(restored.canvases).toEqual(two.canvases);
    expect(restored.activeCanvasId).toBe('c2');

    const items = undo(projectReducer(state, { type: 'canvas/removeItems', itemIds: ['i1', 'i2'] }));
    expect(items.canvases).toEqual(state.canvases);
    expect(items.selectedItemIds).toEqual(state.selectedItemIds);
  });

  it('forgets the record on dismiss, on an added project and on a replaced one', () => {
    const { state, aId } = placed();
    const removed = projectReducer(state, { type: 'screens/remove', ids: [aId] });
    const id = removed.lastDeletion?.id ?? -1;
    expect(projectReducer(removed, { type: 'deletion/dismiss', id }).lastDeletion).toBeNull();
    expect(projectReducer(removed, { type: 'deletion/dismiss', id: id + 1 })).toBe(removed);

    const appended = projectReducer(removed, {
      type: 'project/append',
      patterns: [],
      screenGroups: [],
      screenOrder: [],
      canvases: [{ id: 'c9', name: 'Nine', items: [] }],
      surfaces: [],
      outputMaps: [], cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: [],
    });
    expect(appended.lastDeletion).toBeNull();

    const replaced = projectReducer(removed, {
      type: 'project/replace',
      project: {
        name: 'New',
        patterns: state.patterns,
        screenGroups: [],
        screenOrder: state.screenOrder,
        canvases: state.canvases,
        activePatternId: aId,
        activeCanvasId: 'c1',
        surfaces: [],
        activeSurfaceId: '',
        outputMaps: [], cabling: createCablingSetup(),
        activeOutputMapId: '',
        cover: createDefaultCover(),
        customPages: [],
      },
    });
    expect(replaced.lastDeletion).toBeNull();
  });
});
