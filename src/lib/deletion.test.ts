import { describe, expect, it } from 'vitest';
import type { CanvasItem, CanvasProject } from '../types/canvas';
import type { ScreenGroup, ScreenOrderEntry } from '../types/screenGroup';
import { createDefaultCover } from './customPages';
import { createDefaultPattern } from './defaults';
import {
  captureCanvasDeletion,
  captureItemsDeletion,
  captureScreensDeletion,
  describeDeletion,
  getHeldData,
  restoreDeletion,
  type DeletableState,
  type Deletion,
} from './deletion';
import { normalizeLayout, sortByLayout } from './screenGroups';

const screen = (id: string) => createDefaultPattern({ id, screenName: id.toUpperCase() });
const item = (screenId: string, x = 0): CanvasItem => ({ id: `i${screenId}`, patternId: screenId, x, y: 0 });
const canvas = (id: string, ...items: CanvasItem[]): CanvasProject => ({ id, name: id, items });

/** A state from a short list description: `['a', ['g', 'b', 'c'], 'd']` has the group g with b and c. */
function make(rows: (string | string[])[], extra: Partial<DeletableState> = {}): DeletableState {
  const groups: ScreenGroup[] = [];
  const order: ScreenOrderEntry[] = [];
  const ids: string[] = [];
  for (const row of rows) {
    if (typeof row === 'string') {
      order.push({ type: 'screen', id: row });
      ids.push(row);
      continue;
    }
    const [groupId = '', ...members] = row;
    groups.push({ id: groupId, name: groupId, collapsed: false, screenIds: members });
    order.push({ type: 'group', id: groupId });
    ids.push(...members);
  }
  return {
    patterns: ids.map(screen),
    screenGroups: groups,
    screenOrder: order,
    activeId: ids[0] ?? '',
    canvases: [canvas('c1')],
    activeCanvasId: 'c1',
    selectedItemIds: [],
    surfaces: [],
    activeSurfaceId: '',
    customPages: [],
    cover: createDefaultCover(),
    ...extra,
  };
}

/** The layout in the same short form. */
function rows(state: DeletableState): (string | string[])[] {
  return state.screenOrder.map((e) =>
    e.type === 'screen' ? e.id : [e.id, ...(state.screenGroups.find((g) => g.id === e.id)?.screenIds ?? [])],
  );
}

/** Deletes screens the way the reducer does, without its neighbor rules for the active screen. */
function without(state: DeletableState, ...ids: string[]): DeletableState {
  const patterns = state.patterns.filter((p) => !ids.includes(p.id));
  const layout = normalizeLayout(
    patterns.map((p) => p.id),
    { groups: state.screenGroups, order: state.screenOrder },
  );
  return {
    ...state,
    patterns: sortByLayout(patterns, layout),
    screenGroups: layout.groups,
    screenOrder: layout.order,
    activeId: ids.includes(state.activeId) ? (patterns[0]?.id ?? '') : state.activeId,
    canvases: state.canvases.map((c) => ({ ...c, items: c.items.filter((i) => !ids.includes(i.patternId)) })),
    selectedItemIds: state.selectedItemIds.filter((id) => !ids.some((s) => id === `i${s}`)),
  };
}

function record(deletion: Deletion | null): Deletion {
  if (!deletion) throw new Error('nothing was recorded');
  return deletion;
}

/** Deletes `ids` from `before`, lets `edit` change the result, then undoes. */
function deleteEditUndo(before: DeletableState, ids: string[], edit: (s: DeletableState) => DeletableState = (s) => s) {
  const after = without(before, ...ids);
  const deletion = record(captureScreensDeletion(1, before, after));
  return restoreDeletion(edit(after), deletion);
}

const order = (ids: string[]): Pick<DeletableState, 'screenOrder' | 'patterns'> => ({
  screenOrder: ids.map((id) => ({ type: 'screen', id })),
  patterns: ids.map(screen),
});

describe('restoring screens', () => {
  it('records nothing when nothing was removed', () => {
    const s = make(['a', 'b']);
    expect(captureScreensDeletion(1, s, s)).toBeNull();
    expect(captureItemsDeletion(1, s, s)).toBeNull();
    expect(captureCanvasDeletion(1, s, s)).toBeNull();
  });

  it('puts several neighbors back in their order, also at the start and the end', () => {
    for (const ids of [['a', 'b'], ['b', 'c'], ['c', 'd'], ['a', 'c'], ['b', 'd']]) {
      expect(rows(deleteEditUndo(make(['a', 'b', 'c', 'd']), ids))).toEqual(['a', 'b', 'c', 'd']);
    }
  });

  it('follows the previous neighbor, else the next one, else the start', () => {
    const before = make(['a', 'b', 'c']);
    const moved = deleteEditUndo(before, ['b'], (s) => ({ ...s, ...order(['c', 'a']) }));
    expect(rows(moved)).toEqual(['c', 'a', 'b']);
    const next = deleteEditUndo(before, ['a'], (s) => ({ ...s, ...order(['x', 'c', 'b']) }));
    expect(rows(next)).toEqual(['x', 'c', 'a', 'b']);
    const none = deleteEditUndo(before, ['b'], (s) => ({ ...s, ...order(['x']) }));
    expect(rows(none)).toEqual(['b', 'x']);
    expect(none.patterns.map((p) => p.id)).toEqual(['b', 'x']);
  });

  it('keeps edits made in between', () => {
    const restored = deleteEditUndo(make(['a', 'b', 'c']), ['b'], (s) => ({
      ...s,
      patterns: s.patterns.map((p) => (p.id === 'c' ? { ...p, screenName: 'renamed' } : p)),
    }));
    expect(restored.patterns.map((p) => p.screenName)).toEqual(['A', 'B', 'renamed']);
  });

  it('returns a screen into its group', () => {
    expect(rows(deleteEditUndo(make(['a', ['g', 'b', 'c', 'd'], 'e']), ['c']))).toEqual(['a', ['g', 'b', 'c', 'd'], 'e']);
    expect(rows(deleteEditUndo(make([['g', 'b', 'c'], 'e']), ['b', 'c']))).toEqual([['g', 'b', 'c'], 'e']);
  });

  it('returns to the top level next to its old neighbor when the group was dissolved', () => {
    const before = make(['a', ['g', 'b', 'c', 'd'], 'e']);
    const dissolved = (ids: string[]) => (s: DeletableState) => ({ ...s, screenGroups: [], ...order(ids) });
    expect(rows(deleteEditUndo(before, ['c'], dissolved(['a', 'b', 'd', 'e'])))).toEqual(['a', 'b', 'c', 'd', 'e']);
    // The group neighbor wins over the top-level one
    expect(rows(deleteEditUndo(before, ['b'], dissolved(['a', 'e', 'c', 'd'])))).toEqual(['a', 'e', 'b', 'c', 'd']);
  });

  it('uses the old place of the group when the whole group was deleted and dissolved', () => {
    const restored = deleteEditUndo(make(['a', ['g', 'b', 'c'], 'd']), ['b', 'c'], (s) => ({
      ...s,
      screenGroups: [],
      screenOrder: s.screenOrder.filter((e) => e.type === 'screen'),
    }));
    expect(rows(restored)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('looks through a dissolved group for the neighbor of a top-level screen', () => {
    const restored = deleteEditUndo(make([['g', 'a', 'b'], 'c', 'd']), ['c'], (s) => ({
      ...s,
      screenGroups: [],
      ...order(['d', 'a', 'b']),
    }));
    expect(rows(restored)).toEqual(['d', 'a', 'b', 'c']);
  });
});

describe('restoring canvas places', () => {
  const placed = () =>
    make(['a', 'b', 'c'], {
      canvases: [canvas('c1', item('a', 1), item('b', 2), item('c', 3)), canvas('c2', item('b', 9))],
      selectedItemIds: ['ib'],
    });

  it('brings back the items of deleted screens with id, position, stacking order and selection', () => {
    const before = placed();
    const restored = deleteEditUndo(before, ['b']);
    expect(restored.canvases).toEqual(before.canvases);
    expect(restored.selectedItemIds).toEqual(['ib']);
  });

  it('skips a canvas that was deleted in between', () => {
    const restored = deleteEditUndo(placed(), ['b'], (s) => ({ ...s, canvases: s.canvases.slice(0, 1) }));
    expect(restored.canvases.map((c) => c.id)).toEqual(['c1']);
  });

  it('restores items removed from the canvas and skips a screen that was placed again', () => {
    const before = placed();
    const after = { ...before, canvases: [canvas('c1', item('b', 2)), before.canvases[1]!], selectedItemIds: ['ib'] };
    const deletion = record(captureItemsDeletion(1, before, after));
    expect(describeDeletion(deletion)).toEqual({ before: 'Removed 2 screens from the canvas', name: '', after: '' });
    const again = { ...after, canvases: [canvas('c1', item('b', 2), { ...item('a', 50), id: 'new' }), before.canvases[1]!] };
    expect(restoreDeletion(again, deletion).canvases[0]?.items.map((i) => [i.id, i.x])).toEqual([
      ['ib', 2],
      ['ic', 3],
      ['new', 50],
    ]);
  });

  it('leaves the current selection alone when the removal did not change it, or on another canvas', () => {
    const before = placed();
    const after = { ...before, canvases: [canvas('c1', item('b', 2), item('c', 3)), before.canvases[1]!] };
    const deletion = record(captureItemsDeletion(1, before, after));
    expect(restoreDeletion({ ...after, selectedItemIds: ['ic'] }, deletion).selectedItemIds).toEqual(['ic']);

    const both = { ...after, selectedItemIds: [] };
    const changed = record(captureItemsDeletion(1, before, both));
    expect(restoreDeletion({ ...both, activeCanvasId: 'c2' }, changed).selectedItemIds).toEqual([]);
  });
});

describe('restoring the active screen', () => {
  it('comes back only when the deletion changed it', () => {
    const before = make(['a', 'b', 'c']);
    expect(deleteEditUndo(before, ['a'], (s) => ({ ...s, activeId: 'c' })).activeId).toBe('a');
    expect(deleteEditUndo(before, ['b'], (s) => ({ ...s, activeId: 'c' })).activeId).toBe('c');
  });

  it('records the list selection only when the deletion changed it', () => {
    const before = make(['a', 'b', 'c']);
    const selection = { selected: ['a', 'c'], anchorId: 'c' };
    const unchanged = record(captureScreensDeletion(1, before, without(before, 'b'), selection));
    const changed = record(captureScreensDeletion(1, before, without(before, 'c'), selection));
    expect(unchanged.kind === 'screens' && unchanged.listSelection).toBeNull();
    expect(changed.kind === 'screens' && changed.listSelection).toEqual(selection);
  });
});

describe('restoring a canvas', () => {
  const before = make(['a'], {
    canvases: [canvas('c1'), canvas('c2', item('a', 7)), canvas('c3')],
    activeCanvasId: 'c2',
    selectedItemIds: ['ia'],
  });
  const after = { ...before, canvases: [canvas('c1'), canvas('c3')], activeCanvasId: 'c3', selectedItemIds: [] };

  it('brings back its place, items, name, active state and selection', () => {
    const restored = restoreDeletion(after, record(captureCanvasDeletion(1, before, after, true)));
    expect(restored).toEqual(before);
  });

  it('keeps canvases added in between and follows the neighbor', () => {
    const deletion = record(captureCanvasDeletion(1, before, after));
    const later = { ...after, canvases: [canvas('c4'), canvas('c3'), canvas('c1')] };
    expect(restoreDeletion(later, deletion).canvases.map((c) => c.id)).toEqual(['c4', 'c3', 'c1', 'c2']);
  });
});

describe('toast text and held ids', () => {
  it('names one object and counts several', () => {
    const before = make(['a', 'b', 'c']);
    const one = record(captureScreensDeletion(1, before, without(before, 'b')));
    const two = record(captureScreensDeletion(2, before, without(before, 'b', 'c')));
    expect(describeDeletion(one)).toEqual({ before: 'Deleted "', name: 'B', after: '"' });
    expect(describeDeletion(two).before).toBe('Deleted 2 screens');
  });

  it('calls an unnamed object Untitled', () => {
    const before = make(['a'], { canvases: [canvas('c1'), { ...canvas('c2'), name: '' }] });
    const after = { ...before, canvases: [canvas('c1')] };
    expect(describeDeletion(record(captureCanvasDeletion(1, before, after))).name).toBe('Untitled');
  });

  it('lists what only the record still holds', () => {
    const before = make([['g', 'a', 'b']], { canvases: [canvas('c1', item('a'), item('b'))] });
    const held = getHeldData(captureScreensDeletion(1, before, without(before, 'a')));
    expect(held.patterns.map((p) => p.id)).toEqual(['a']);
    expect(held.screenGroups.map((g) => g.id)).toEqual(['g']);
    expect(held.canvases.flatMap((c) => c.items.map((i) => i.id))).toEqual(['ia']);
    expect(getHeldData(null).patterns).toEqual([]);
  });
});
