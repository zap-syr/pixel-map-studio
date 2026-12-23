import { describe, expect, it } from 'vitest';
import { getExportLabel, getExportTargets } from './exportTargets';

describe('getExportTargets', () => {
  const items = ['a', 'b', 'c'];
  const targets = (checked: string[], active: string) =>
    getExportTargets(
      items,
      (id) => checked.includes(id),
      (id) => id === active,
    );

  it('takes exactly the checked items, in list order', () => {
    expect(targets(['c', 'a'], 'b')).toEqual(['a', 'c']);
  });

  it('takes one checked item even when another one is active', () => {
    expect(targets(['b'], 'a')).toEqual(['b']);
  });

  it('takes the active item when nothing is checked', () => {
    expect(targets([], 'b')).toEqual(['b']);
  });

  it('ignores checks of items that are gone', () => {
    expect(targets(['gone'], 'c')).toEqual(['c']);
  });

  it('is empty without checks and without an active item', () => {
    expect(targets([], '')).toEqual([]);
  });
});

describe('getExportLabel', () => {
  it('names a single item', () => {
    expect(getExportLabel(['PJ 2'], 'projector')).toBe('Export PJ 2');
    expect(getExportLabel(['SCREEN 1'], 'screen')).toBe('Export SCREEN 1');
  });

  it('calls a blank name Untitled, as the lists do', () => {
    expect(getExportLabel([''], 'screen')).toBe('Export Untitled');
  });

  it('counts several items', () => {
    expect(getExportLabel(['a', 'b'], 'projector')).toBe('Export 2 projectors');
    expect(getExportLabel(['a', 'b', 'c'], 'screen')).toBe('Export 3 screens');
    expect(getExportLabel(['a', 'b'], 'canvas', 'canvases')).toBe('Export 2 canvases');
    expect(getExportLabel(['a', 'b'], 'surface')).toBe('Export 2 surfaces');
  });

  it('falls back to a neutral text without items', () => {
    expect(getExportLabel([], 'projector')).toBe('Export PNG');
  });
});
