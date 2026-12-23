import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import { getActiveProjectorKey, getProjectorKeys, getSelectedProjector } from './projectorKeys';
import { getProjectorBatch, getProjectorExportLabel, getProjectorGroups } from './projectorList';

const split = (id: string, across: number, down: number, extra: Partial<SurfaceConfig> = {}) =>
  createDefaultSurface({ id, mode: 'projectors', gridChosen: true, across, down, widthM: 18, heightM: 4.5, ...extra });
const whole = createDefaultSurface({ id: 'w' });

describe('projectors list', () => {
  it('groups only the surfaces split between projectors, in list order', () => {
    const groups = getProjectorGroups([split('a', 3, 1), whole, split('b', 2, 2, { projectorNames: { 1: 'Left' } })]);
    expect(groups.map((g) => [g.surface.id, g.rows.length])).toEqual([
      ['a', 3],
      ['b', 4],
    ]);
    expect(groups[0]?.rows.map((r) => r.position)).toEqual(['x 0, y 0', 'x 1440, y 0', 'x 2880, y 0']);
    expect(groups[1]?.rows.map((r) => r.name)).toEqual(['PJ 1', 'Left', 'PJ 3', 'PJ 4']);
    expect(groups[1]?.rows.map((r) => r.key)).toEqual(['b:0', 'b:1', 'b:2', 'b:3']);
  });

  it('lists the same keys without doing the math of the surfaces', () => {
    const surfaces = [split('a', 3, 1), whole, split('b', 1, 1)];
    expect(getProjectorKeys(surfaces)).toEqual(getProjectorGroups(surfaces).flatMap((g) => g.rows.map((r) => r.key)));
  });

  it('falls back to the last projector when the grid became smaller', () => {
    expect(getSelectedProjector(split('a', 3, 1), {})).toBe(0);
    expect(getSelectedProjector(split('a', 2, 2), { a: 3 })).toBe(3);
    expect(getSelectedProjector(split('a', 2, 1), { a: 3 })).toBe(1);
  });

  it('exports the checked projectors, or the shown one when none is', () => {
    const surfaces = [split('a', 2, 1), split('b', 2, 1), whole];
    const keys = (checked: string[], activeKey = 'a:0') =>
      getProjectorBatch(surfaces, new Set(checked), activeKey).map((t) => `${t.surface.id}:${t.index}`);
    expect(keys([])).toEqual(['a:0']);
    expect(keys(['a:1'])).toEqual(['a:1']);
    expect(keys(['b:1', 'a:0'])).toEqual(['a:0', 'b:1']);
    expect(keys(['gone:0'], 'b:1')).toEqual(['b:1']);
    // The shown surface is not split
    expect(keys([], '')).toEqual([]);
    expect(keys(['b:0'], '')).toEqual(['b:0']);
  });

  it('names the surface of a single projector only when several surfaces are split', () => {
    const a = split('a', 2, 1, { name: 'SURFACE 1' });
    const b = split('b', 2, 1, { name: 'SURFACE 2' });
    const one = [{ surface: b, index: 1 }];
    expect(getProjectorExportLabel([b, whole], one)).toBe('Export PJ 2');
    expect(getProjectorExportLabel([a, b], one)).toBe('Export PJ 2 of SURFACE 2');
    const blank = split('c', 2, 1, { name: '' });
    expect(getProjectorExportLabel([a, blank], [{ surface: blank, index: 0 }])).toBe('Export PJ 1 of Untitled');
    expect(getProjectorExportLabel([a, b], [...one, { surface: a, index: 0 }])).toBe('Export 2 projectors');
    expect(getProjectorExportLabel([a, b], [])).toBe('Export PNG');
  });

  it('has a shown projector only on a split surface', () => {
    expect(getActiveProjectorKey(split('a', 3, 1), { a: 2 })).toBe('a:2');
    expect(getActiveProjectorKey(whole, {})).toBe('');
  });
});
