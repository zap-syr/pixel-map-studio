import { describe, expect, it } from 'vitest';
import { pruneIds, toggleAllIds, toggleId } from './checkedIds';

describe('pruneIds', () => {
  it('drops ids that no longer exist', () => {
    expect([...pruneIds(new Set(['a', 'b', 'x']), ['a', 'b', 'c'])]).toEqual(['a', 'b']);
  });

  it('returns the same set when nothing is dropped', () => {
    const checked = new Set(['a']);
    expect(pruneIds(checked, ['a', 'b'])).toBe(checked);
  });
});

describe('toggleId', () => {
  it('adds and removes without changing the input', () => {
    const start = new Set(['a']);
    const added = toggleId(start, 'b');
    expect([...added]).toEqual(['a', 'b']);
    expect([...toggleId(added, 'a')]).toEqual(['b']);
    expect([...start]).toEqual(['a']);
  });
});

describe('toggleAllIds', () => {
  it('checks everything unless everything is already checked', () => {
    expect([...toggleAllIds(new Set(['a']), ['a', 'b'])]).toEqual(['a', 'b']);
    expect([...toggleAllIds(new Set(['a', 'b']), ['a', 'b'])]).toEqual([]);
  });

  it('stays empty for an empty list', () => {
    expect(toggleAllIds(new Set(), []).size).toBe(0);
  });
});
