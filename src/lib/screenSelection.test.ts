import { describe, expect, it } from 'vitest';
import {
  getDeletionIds,
  getSelectAllState,
  resolveSelection,
  selectAll,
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

  it('toggleMany keeps a selection that consists of the members only', () => {
    expect(toggleMany(ALL, ['c', 'd'], 'c', ['c', 'd'])?.selected).toEqual(['c', 'd']);
  });
});

describe('selectAll and deletion', () => {
  it('select all keeps the active screen', () => {
    expect(selectAll(ALL, 'c')).toEqual({ selected: ALL, activeId: 'c', anchorId: 'c' });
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
