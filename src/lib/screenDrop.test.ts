import { describe, expect, it } from 'vitest';
import type { ScreenLayout } from '../types/screenGroup';
import { getDropIndicator, resolveDropTarget, type DragSource } from './screenDrop';
import { moveGroup, moveScreens } from './screenGroups';

/** a, [g1: b c], d, [g2: empty], [g3 (collapsed): e], f */
function sample(): ScreenLayout {
  return {
    groups: [
      { id: 'g1', name: 'Wings', collapsed: false, screenIds: ['b', 'c'] },
      { id: 'g2', name: 'Spare', collapsed: false, screenIds: [] },
      { id: 'g3', name: 'Closed', collapsed: true, screenIds: ['e'] },
    ],
    order: [
      { type: 'screen', id: 'a' },
      { type: 'group', id: 'g1' },
      { type: 'screen', id: 'd' },
      { type: 'group', id: 'g2' },
      { type: 'group', id: 'g3' },
      { type: 'screen', id: 'f' },
    ],
  };
}

const one = (id: string): DragSource => ({ kind: 'screens', ids: [id] });

describe('dragging screens', () => {
  it('drops before or after a screen by the pointer half', () => {
    expect(resolveDropTarget(sample(), one('a'), { kind: 'screen', id: 'd', ratio: 0.2 })).toEqual({ type: 'screen', id: 'd', mode: 'before' });
    expect(resolveDropTarget(sample(), one('a'), { kind: 'screen', id: 'd', ratio: 0.8 })).toEqual({ type: 'screen', id: 'd', mode: 'after' });
  });

  it('does nothing when dropped on one of the moved screens', () => {
    expect(resolveDropTarget(sample(), { kind: 'screens', ids: ['a', 'd'] }, { kind: 'screen', id: 'd', ratio: 0.5 })).toBeNull();
  });

  it('drops into a group by default and before it on its top edge', () => {
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group', id: 'g1', ratio: 0.5 })).toEqual({ type: 'group', id: 'g1', mode: 'into' });
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group', id: 'g1', ratio: 0.1 })).toEqual({ type: 'group', id: 'g1', mode: 'before' });
  });

  it('allows "after" on the bottom edge only for a closed or empty group', () => {
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group', id: 'g1', ratio: 0.9 })).toEqual({ type: 'group', id: 'g1', mode: 'into' });
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group', id: 'g3', ratio: 0.9 })).toEqual({ type: 'group', id: 'g3', mode: 'after' });
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group', id: 'g2', ratio: 0.9 })).toEqual({ type: 'group', id: 'g2', mode: 'after' });
  });

  it('drops into an empty group through its hint slot', () => {
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group-empty', id: 'g2' })).toEqual({ type: 'group', id: 'g2', mode: 'into' });
    expect(resolveDropTarget(sample(), one('a'), { kind: 'group-empty', id: 'nope' })).toBeNull();
  });

  it('drops below the last row after it, unless that is the moved screen', () => {
    expect(resolveDropTarget(sample(), one('a'), { kind: 'end' })).toEqual({ type: 'screen', id: 'f', mode: 'after' });
    expect(resolveDropTarget(sample(), one('f'), { kind: 'end' })).toBeNull();
    const endsWithGroup: ScreenLayout = { ...sample(), order: sample().order.slice(0, 5) };
    expect(resolveDropTarget(endsWithGroup, one('a'), { kind: 'end' })).toEqual({ type: 'group', id: 'g3', mode: 'after' });
  });

  it('gives targets that moveScreens understands', () => {
    const layout = sample();
    const target = resolveDropTarget(layout, one('a'), { kind: 'group', id: 'g2', ratio: 0.5 });
    expect(target).not.toBeNull();
    if (!target) return;
    expect(moveScreens(layout, ['a'], target).groups.find((g) => g.id === 'g2')?.screenIds).toEqual(['a']);
  });
});

describe('dragging a group', () => {
  const drag: DragSource = { kind: 'group', id: 'g1' };

  it('drops before or after another group or top-level screen', () => {
    expect(resolveDropTarget(sample(), drag, { kind: 'group', id: 'g3', ratio: 0.2 })).toEqual({ type: 'group', id: 'g3', mode: 'before' });
    expect(resolveDropTarget(sample(), drag, { kind: 'screen', id: 'f', ratio: 0.9 })).toEqual({ type: 'screen', id: 'f', mode: 'after' });
  });

  it('never drops onto itself or onto its own members', () => {
    expect(resolveDropTarget(sample(), drag, { kind: 'group', id: 'g1', ratio: 0.5 })).toBeNull();
    expect(resolveDropTarget(sample(), drag, { kind: 'screen', id: 'b', ratio: 0.5 })).toBeNull();
  });

  it('never goes into a group: the empty hint means "after that group"', () => {
    expect(resolveDropTarget(sample(), drag, { kind: 'group-empty', id: 'g2' })).toEqual({ type: 'group', id: 'g2', mode: 'after' });
    expect(resolveDropTarget(sample(), drag, { kind: 'group', id: 'g2', ratio: 0.5 })?.mode).not.toBe('into');
  });

  it('drops below the last row, unless the group is already last', () => {
    expect(resolveDropTarget(sample(), drag, { kind: 'end' })).toEqual({ type: 'screen', id: 'f', mode: 'after' });
    const groupLast: ScreenLayout = { ...sample(), order: [...sample().order.filter((e) => e.id !== 'g1'), { type: 'group', id: 'g1' }] };
    expect(resolveDropTarget(groupLast, drag, { kind: 'end' })).toBeNull();
  });

  it('gives targets that moveGroup understands, also for a screen inside another group', () => {
    const layout: ScreenLayout = { ...sample(), groups: sample().groups.map((g) => (g.id === 'g3' ? { ...g, collapsed: false } : g)) };
    const target = resolveDropTarget(layout, drag, { kind: 'screen', id: 'e', ratio: 0.9 });
    expect(target).toEqual({ type: 'screen', id: 'e', mode: 'after' });
    if (!target) return;
    const moved = moveGroup(layout, 'g1', target);
    const rows = moved.order.map((e) => e.id);
    expect(rows.indexOf('g1')).toBe(rows.indexOf('g3') + 1);
  });
});

describe('getDropIndicator', () => {
  const layout = sample();

  it('points at the row for screen targets and at the block for group targets', () => {
    expect(getDropIndicator(layout, one('a'), { type: 'screen', id: 'd', mode: 'before' })).toEqual({ key: 's:d', mode: 'before' });
    expect(getDropIndicator(layout, one('a'), { type: 'group', id: 'g1', mode: 'into' })).toEqual({ key: 'g:g1', mode: 'into' });
    expect(getDropIndicator(layout, one('a'), { type: 'group', id: 'g3', mode: 'after' })).toEqual({ key: 'g:g3', mode: 'after' });
  });

  it('shows a dragged group on the block of the grouped screen under the pointer', () => {
    expect(getDropIndicator(layout, { kind: 'group', id: 'g3' }, { type: 'screen', id: 'b', mode: 'before' })).toEqual({ key: 'g:g1', mode: 'before' });
    expect(getDropIndicator(layout, one('a'), { type: 'screen', id: 'b', mode: 'before' })).toEqual({ key: 's:b', mode: 'before' });
  });
});
