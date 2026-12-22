import { describe, expect, it } from 'vitest';
import type { ScreenLayout } from '../types/screenGroup';
import { flattenLayout, moveGroup, moveScreens } from './screenGroups';
import { getStepMove, type StepDirection, type StepMove, type StepSource } from './screenReorder';

/** a, b, G1 [c, d, e], f, G2 [g], h */
const layout: ScreenLayout = {
  groups: [
    { id: 'G1', name: 'Group 1', collapsed: false, screenIds: ['c', 'd', 'e'] },
    { id: 'G2', name: 'Group 2', collapsed: false, screenIds: ['g'] },
  ],
  order: [
    { type: 'screen', id: 'a' },
    { type: 'screen', id: 'b' },
    { type: 'group', id: 'G1' },
    { type: 'screen', id: 'f' },
    { type: 'group', id: 'G2' },
    { type: 'screen', id: 'h' },
  ],
};

const screens = (rowId: string, ids: string[] = [rowId]): StepSource => ({ kind: 'screens', ids, rowId });

/** The list order after applying the move with the store's own layout operations. */
function apply(move: StepMove | null): string[] | null {
  if (!move) return null;
  const next = move.kind === 'screens' ? moveScreens(layout, move.ids, move.target) : moveGroup(layout, move.id, move.target);
  return flattenLayout(next);
}

const step = (source: StepSource, direction: StepDirection) => apply(getStepMove(layout, source, direction));

describe('getStepMove for screens', () => {
  it('moves a top-level screen one row down and up', () => {
    expect(step(screens('a'), 1)).toEqual(['b', 'a', 'c', 'd', 'e', 'f', 'g', 'h']);
    expect(step(screens('b'), -1)).toEqual(['b', 'a', 'c', 'd', 'e', 'f', 'g', 'h']);
  });

  it('hops over a whole group row at the top level', () => {
    // b is followed by the group row G1: b ends up after the group, outside it
    const down = apply(getStepMove(layout, screens('b'), 1));
    expect(down).toEqual(['a', 'c', 'd', 'e', 'b', 'f', 'g', 'h']);
    const up = apply(getStepMove(layout, screens('f'), -1));
    expect(up).toEqual(['a', 'b', 'f', 'c', 'd', 'e', 'g', 'h']);
  });

  it('moves inside a group and stops at its edges', () => {
    expect(step(screens('d'), -1)).toEqual(['a', 'b', 'd', 'c', 'e', 'f', 'g', 'h']);
    expect(step(screens('d'), 1)).toEqual(['a', 'b', 'c', 'e', 'd', 'f', 'g', 'h']);
    expect(getStepMove(layout, screens('c'), -1)).toBeNull();
    expect(getStepMove(layout, screens('e'), 1)).toBeNull();
    expect(getStepMove(layout, screens('g'), 1)).toBeNull();
  });

  it('stops at the ends of the top level', () => {
    expect(getStepMove(layout, screens('a'), -1)).toBeNull();
    expect(getStepMove(layout, screens('h'), 1)).toBeNull();
  });

  it('moves a contiguous selection as a block', () => {
    expect(step(screens('c', ['c', 'd']), 1)).toEqual(['a', 'b', 'e', 'c', 'd', 'f', 'g', 'h']);
    expect(step(screens('d', ['c', 'd']), -1)).toBeNull();
    expect(step(screens('a', ['a', 'b']), 1)).toEqual(['c', 'd', 'e', 'a', 'b', 'f', 'g', 'h']);
  });

  it('gathers a scattered selection next to the passed row', () => {
    // a and f with b and the group G1 between them: both move past the group G2
    const move = getStepMove(layout, screens('a', ['a', 'f']), 1);
    expect(move).toMatchObject({ kind: 'screens', ids: ['a', 'f'], target: { type: 'group', id: 'G2', mode: 'after' } });
    expect(apply(move)).toEqual(['b', 'c', 'd', 'e', 'g', 'a', 'f', 'h']);
    expect(getStepMove(layout, screens('a', ['a', 'f']), -1)).toBeNull();
  });

  it('moves only the selected screens on the same level as the focused row', () => {
    const move = getStepMove(layout, screens('a', ['a', 'd']), 1);
    expect(move).toMatchObject({ kind: 'screens', ids: ['a'] });
  });

  it('moves only the focused row when it is not part of the given ids', () => {
    expect(getStepMove(layout, screens('f', ['a', 'b']), 1)).toMatchObject({ kind: 'screens', ids: ['f'] });
  });

  it('returns null for unknown screens', () => {
    expect(getStepMove(layout, screens('zz'), 1)).toBeNull();
  });
});

describe('getStepMove for groups', () => {
  const group = (id: string): StepSource => ({ kind: 'group', id });

  it('moves a group row past a neighbor screen or group', () => {
    expect(step(group('G1'), 1)).toEqual(['a', 'b', 'f', 'c', 'd', 'e', 'g', 'h']);
    expect(step(group('G1'), -1)).toEqual(['a', 'c', 'd', 'e', 'b', 'f', 'g', 'h']);
    expect(step(group('G2'), -1)).toEqual(['a', 'b', 'c', 'd', 'e', 'g', 'f', 'h']);
  });

  it('stops at the ends and ignores unknown groups', () => {
    const only: ScreenLayout = { groups: layout.groups, order: [{ type: 'group', id: 'G1' }, { type: 'group', id: 'G2' }] };
    expect(getStepMove(only, group('G1'), -1)).toBeNull();
    expect(getStepMove(only, group('G2'), 1)).toBeNull();
    expect(getStepMove(layout, group('nope'), 1)).toBeNull();
  });
});
