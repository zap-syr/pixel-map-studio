import { describe, expect, it } from 'vitest';
import {
  collapseSelection,
  getDeletionIds,
  getEffectiveSelection,
  getRowTargets,
  getSelectAllState,
  resolveSelection,
  selectAll,
  selectAllScreens,
  selectMany,
  selectOnly,
  selectRange,
  stepActive,
  toggleMany,
  toggleSelection,
} from './screenSelection';

const ALL = ['a', 'b', 'c', 'd', 'e'];

describe('resolveSelection', () => {
  it('keeps a stored selection that contains the active screen, in list order', () => {
    expect(resolveSelection(ALL, ['d', 'b'], 'b')).toEqual(['b', 'd']);
  });

  it('collapses to the active screen when the active one is not part of the stored selection', () => {
    expect(resolveSelection(ALL, ['a', 'b'], 'c')).toEqual(['c']);
    expect(resolveSelection(ALL, [], 'c')).toEqual(['c']);
  });

  it('drops screens that no longer exist', () => {
    expect(resolveSelection(['a', 'b'], ['a', 'gone', 'b'], 'a')).toEqual(['a', 'b']);
    expect(resolveSelection(['a'], ['gone', 'a'], 'a')).toEqual(['a']);
  });

  it('ignores a set that was stored for another active screen', () => {
    expect(resolveSelection(ALL, ALL, 'a', 'b')).toEqual(['a']);
    expect(resolveSelection(ALL, ALL, 'a', null)).toEqual(['a']);
    expect(resolveSelection(ALL, ['a', 'c'], 'a', 'a')).toEqual(['a', 'c']);
  });

  it('does not bring back an old selection after select all, add screen, delete screen', () => {
    // Select all while "a" is active
    const stored = { ids: [...ALL], for: 'a' };
    // + Screen: "f" becomes active; the set stored for "a" does not apply
    const withNew = [...ALL, 'f'];
    expect(resolveSelection(withNew, stored.ids, 'f', stored.for)).toEqual(['f']);
    // The hook forgets the stale set as soon as it sees the mismatch
    const cleared = { ids: [] as string[], for: 'f' };
    // Delete "f": "a" is active again, but nothing stored belongs to it
    expect(resolveSelection(ALL, cleared.ids, 'a', cleared.for)).toEqual(['a']);
    expect(getDeletionIds(ALL, resolveSelection(ALL, cleared.ids, 'a', cleared.for), 'a')).toEqual(['a']);
  });
});

describe('getEffectiveSelection', () => {
  it('keeps only visible screens', () => {
    expect(getEffectiveSelection(['a', 'b', 'c'], ['a', 'c', 'd'], 'a')).toEqual(['a', 'c']);
  });

  it('is just the active screen when it is hidden', () => {
    expect(getEffectiveSelection(['a', 'b', 'c'], ['a', 'c'], 'b')).toEqual(['b']);
  });
});

describe('getRowTargets', () => {
  it('uses the whole selection for a selected row and the row alone otherwise', () => {
    expect(getRowTargets(['a', 'b'], 'b')).toEqual(['a', 'b']);
    expect(getRowTargets(['a', 'b'], 'c')).toEqual(['c']);
    expect(getRowTargets(['a'], 'a')).toEqual(['a']);
  });
});

describe('collapseSelection', () => {
  it('drops the members of the collapsed group', () => {
    expect(collapseSelection(['a', 'b', 'c'], 'a', ['b', 'c'])).toEqual(['a']);
    expect(collapseSelection(['a', 'b', 'c', 'd'], 'a', ['c', 'd'])).toEqual(['a', 'b']);
  });

  it('leaves the active screen alone when it is inside the group', () => {
    expect(collapseSelection(['a', 'b', 'c'], 'b', ['b', 'c'])).toEqual(['b']);
  });
});

describe('toggleSelection', () => {
  it('adds a screen and makes it active', () => {
    expect(toggleSelection(ALL, ['b'], 'b', 'd')).toEqual({ selected: ['b', 'd'], activeId: 'd', anchorId: 'd' });
  });

  it('removes a screen; the active one hands over to the first remaining screen', () => {
    expect(toggleSelection(ALL, ['b', 'd'], 'd', 'b')).toEqual({ selected: ['d'], activeId: 'd', anchorId: 'd' });
    expect(toggleSelection(ALL, ['b', 'c', 'd'], 'c', 'c')).toEqual({ selected: ['b', 'd'], activeId: 'b', anchorId: 'b' });
  });

  it('never removes the last selected screen', () => {
    expect(toggleSelection(ALL, ['b'], 'b', 'b').selected).toEqual(['b']);
  });
});

describe('selectRange', () => {
  it('selects the visible screens between the anchor and the click, in both directions', () => {
    expect(selectRange(ALL, ALL, ['b'], 'b', 'b', 'd').selected).toEqual(['b', 'c', 'd']);
    expect(selectRange(ALL, ALL, ['d'], 'd', 'd', 'b').selected).toEqual(['b', 'c', 'd']);
  });

  it('uses the active screen when the anchor is missing or hidden', () => {
    expect(selectRange(ALL, ALL, ['c'], null, 'c', 'e').selected).toEqual(['c', 'd', 'e']);
    expect(selectRange(ALL, ['a', 'c', 'e'], ['c'], 'b', 'c', 'e').selected).toEqual(['c', 'e']);
  });

  it('skips hidden screens of collapsed groups but keeps the list order', () => {
    const result = selectRange(ALL, ['a', 'd', 'e'], ['a'], 'a', 'a', 'e');
    expect(result.selected).toEqual(['a', 'd', 'e']);
    expect(result.activeId).toBe('e');
    expect(result.anchorId).toBe('a');
  });

  it('adds to the current selection when additive', () => {
    expect(selectRange(ALL, ALL, ['a'], 'c', 'a', 'd', true).selected).toEqual(['a', 'c', 'd']);
  });

  it('falls back to a single selection for an unknown row', () => {
    expect(selectRange(ALL, ['a'], ['a'], 'a', 'a', 'zz')).toEqual(selectOnly('zz'));
  });
});

describe('group helpers', () => {
  it('selectMany selects the members and makes the first one active', () => {
    expect(selectMany(ALL, ['d', 'b'])).toEqual({ selected: ['b', 'd'], activeId: 'b', anchorId: 'b' });
    expect(selectMany(ALL, [])).toBeNull();
    expect(selectMany(ALL, ['zz'])).toBeNull();
  });

  it('toggleMany adds members that are not all selected', () => {
    expect(toggleMany(ALL, ['a'], 'a', ['c', 'd'])).toEqual({ selected: ['a', 'c', 'd'], activeId: 'c', anchorId: 'c' });
  });

  it('toggleMany removes members that are all selected when something else stays selected', () => {
    expect(toggleMany(ALL, ['a', 'c', 'd'], 'c', ['c', 'd'])).toEqual({ selected: ['a'], activeId: 'a', anchorId: 'a' });
  });

  it('toggleMany leaves only the active screen when nothing but the members is selected', () => {
    expect(toggleMany(ALL, ['c', 'd'], 'd', ['c', 'd'])).toEqual({ selected: ['d'], activeId: 'd', anchorId: 'd' });
  });
});

describe('selectAll and deletion', () => {
  it('select all keeps the active screen', () => {
    expect(selectAll(ALL, 'c')).toEqual({ selected: ALL, activeId: 'c', anchorId: 'c' });
  });

  it('select all of the screens list takes hidden screens too and opens their groups', () => {
    const groups = [
      { id: 'closed', name: 'A', collapsed: true, screenIds: ['b', 'c'] },
      { id: 'open', name: 'B', collapsed: false, screenIds: ['d'] },
      { id: 'empty', name: 'C', collapsed: true, screenIds: [] },
    ];
    expect(selectAllScreens(ALL, groups, 'b')).toEqual({
      change: { selected: ALL, activeId: 'b', anchorId: 'b' },
      expand: ['closed'],
    });
  });

  it('deletes the selection', () => {
    expect(getDeletionIds(ALL, ['b', 'c'], 'b')).toEqual(['b', 'c']);
  });

  it('never deletes every screen: the active one stays', () => {
    expect(getDeletionIds(ALL, ALL, 'c')).toEqual(['a', 'b', 'd', 'e']);
    expect(getDeletionIds(['a'], ['a'], 'a')).toEqual([]);
  });
});

describe('stepActive and select all state', () => {
  it('moves the active row and stops at the ends', () => {
    expect(stepActive(ALL, 'b', 1)).toBe('c');
    expect(stepActive(ALL, 'a', -1)).toBe('a');
    expect(stepActive(ALL, 'e', 1)).toBe('e');
  });

  it('starts at the matching end when the active screen is hidden', () => {
    expect(stepActive(['a', 'e'], 'c', 1)).toBe('a');
    expect(stepActive(['a', 'e'], 'c', -1)).toBe('e');
    expect(stepActive([], 'c', 1)).toBeNull();
  });

  it('reports the select all checkbox state', () => {
    expect(getSelectAllState(3, 1)).toBe('none');
    expect(getSelectAllState(3, 2)).toBe('some');
    expect(getSelectAllState(3, 3)).toBe('all');
    expect(getSelectAllState(1, 1)).toBe('none');
    expect(getSelectAllState(0, 0)).toBe('none');
  });
});
