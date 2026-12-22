import type { DropTarget, ScreenLayout } from '../types/screenGroup';
import { findGroupOf } from './screenGroups';

/**
 * Keyboard reordering of the screens list (the alternative to dragging, WCAG 2.5.7): Alt+Arrow moves the
 * selected screens or a group one row up or down within the same level. A level is the top-level list (screens
 * and group rows together) or the members of one group; a move never changes the level, so leaving or entering
 * a group stays a menu action ("Remove from group", "Move to group").
 */

export type StepDirection = -1 | 1;

/** What to move: screens (the row that has the focus decides the level) or a group row. */
export type StepSource = { kind: 'screens'; ids: readonly string[]; rowId: string } | { kind: 'group'; id: string };

/** A move expressed with the store's own drop targets, ready for `moveScreens` / `moveGroup`. */
export type StepMove =
  | { kind: 'screens'; ids: string[]; target: DropTarget }
  | { kind: 'group'; id: string; target: DropTarget };

/** One row of a level: a screen, or a group row at the top level. */
interface LevelRow {
  type: 'screen' | 'group';
  id: string;
}

function levelOfScreen(layout: ScreenLayout, screenId: string): LevelRow[] | null {
  const group = findGroupOf(layout, screenId);
  if (group) return group.screenIds.map((id) => ({ type: 'screen', id }));
  if (!layout.order.some((e) => e.type === 'screen' && e.id === screenId)) return null;
  return layout.order.map((e) => ({ type: e.type, id: e.id }));
}

/**
 * The move that shifts the source one row in `direction`, or null when it cannot move (already first or last
 * of its level, unknown ids). Several selected screens move as one block: they are gathered next to the row
 * that was passed, which is a plain one-row shift when they were next to each other. Selected screens that are
 * not on the focused row's level stay where they are.
 */
export function getStepMove(layout: ScreenLayout, source: StepSource, direction: StepDirection): StepMove | null {
  if (source.kind === 'group') {
    if (!layout.groups.some((g) => g.id === source.id)) return null;
    const rows = layout.order;
    const at = rows.findIndex((e) => e.type === 'group' && e.id === source.id);
    const neighbor = rows[at + direction];
    if (at === -1 || !neighbor) return null;
    return { kind: 'group', id: source.id, target: { type: neighbor.type, id: neighbor.id, mode: direction < 0 ? 'before' : 'after' } };
  }

  const level = levelOfScreen(layout, source.rowId);
  if (!level) return null;
  const wanted = new Set(source.ids.includes(source.rowId) ? source.ids : [source.rowId]);
  const indexes = level.flatMap((row, i) => (row.type === 'screen' && wanted.has(row.id) ? [i] : []));
  const first = indexes[0];
  const last = indexes[indexes.length - 1];
  if (first === undefined || last === undefined) return null;
  const neighbor = direction < 0 ? level[first - 1] : level[last + 1];
  if (!neighbor) return null;
  return {
    kind: 'screens',
    ids: indexes.flatMap((i) => level[i]?.id ?? []),
    target: { type: neighbor.type, id: neighbor.id, mode: direction < 0 ? 'before' : 'after' },
  };
}
