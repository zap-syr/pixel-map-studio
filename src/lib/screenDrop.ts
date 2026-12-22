import type { DropMode, DropTarget, ScreenLayout } from '../types/screenGroup';
import { findGroupOf } from './screenGroups';

/**
 * Pure drop target resolution for drag reordering in the screens list. The component only measures which row
 * the pointer is over (and how far down that row, 0 to 1); the rules live here so they can be tested.
 */

/** What is being dragged: one or more screens, or a group row. */
export type DragSource = { kind: 'screens'; ids: readonly string[] } | { kind: 'group'; id: string };

/** The row under the pointer. `ratio` is the pointer position inside the row, 0 (top) to 1 (bottom). */
export type DropHit =
  | { kind: 'screen'; id: string; ratio: number }
  | { kind: 'group'; id: string; ratio: number }
  /** The "Drop screens here" slot of an empty group. */
  | { kind: 'group-empty'; id: string }
  /** Empty space below the last row. */
  | { kind: 'end' };

/** Where the insertion line (or the "into" highlight) is drawn: a screen row (`s:id`) or a whole group block (`g:id`). */
export interface DropIndicator {
  key: string;
  mode: DropMode;
}

/** Share of a group row's height that means "before it" (top) and, when it cannot hold screens, "after it" (bottom). */
const GROUP_EDGE = 0.25;

function lastEntry(layout: ScreenLayout) {
  return layout.order[layout.order.length - 1];
}

/** Drop target for the pointer position, or null when dropping here would change nothing (or is not allowed). */
export function resolveDropTarget(layout: ScreenLayout, source: DragSource, hit: DropHit): DropTarget | null {
  if (source.kind === 'screens') return resolveScreensDrop(layout, source.ids, hit);
  return resolveGroupDrop(layout, source.id, hit);
}

function resolveScreensDrop(layout: ScreenLayout, moving: readonly string[], hit: DropHit): DropTarget | null {
  switch (hit.kind) {
    case 'screen':
      if (moving.includes(hit.id)) return null;
      return { type: 'screen', id: hit.id, mode: hit.ratio < 0.5 ? 'before' : 'after' };
    case 'group': {
      const group = layout.groups.find((g) => g.id === hit.id);
      if (!group) return null;
      if (hit.ratio < GROUP_EDGE) return { type: 'group', id: hit.id, mode: 'before' };
      // The lower edge of an open group with members belongs to its children, so only a closed or empty group has an "after"
      if (hit.ratio > 1 - GROUP_EDGE && (group.collapsed || group.screenIds.length === 0)) {
        return { type: 'group', id: hit.id, mode: 'after' };
      }
      return { type: 'group', id: hit.id, mode: 'into' };
    }
    case 'group-empty':
      return layout.groups.some((g) => g.id === hit.id) ? { type: 'group', id: hit.id, mode: 'into' } : null;
    case 'end': {
      const last = lastEntry(layout);
      if (!last) return null;
      if (last.type === 'screen' && moving.includes(last.id)) return null;
      return { type: last.type, id: last.id, mode: 'after' };
    }
  }
}

function resolveGroupDrop(layout: ScreenLayout, groupId: string, hit: DropHit): DropTarget | null {
  switch (hit.kind) {
    case 'screen': {
      // A screen inside a group stands for that group's row
      if (findGroupOf(layout, hit.id)?.id === groupId) return null;
      return { type: 'screen', id: hit.id, mode: hit.ratio < 0.5 ? 'before' : 'after' };
    }
    case 'group':
      if (hit.id === groupId) return null;
      return { type: 'group', id: hit.id, mode: hit.ratio < 0.5 ? 'before' : 'after' };
    case 'group-empty':
      return hit.id === groupId ? null : { type: 'group', id: hit.id, mode: 'after' };
    case 'end': {
      const last = lastEntry(layout);
      if (!last || (last.type === 'group' && last.id === groupId)) return null;
      return { type: last.type, id: last.id, mode: 'after' };
    }
  }
}

/** Which element shows the drop feedback for a target. A dragged group dropped on a grouped screen targets its group. */
export function getDropIndicator(layout: ScreenLayout, source: DragSource, target: DropTarget): DropIndicator {
  if (target.type === 'group') return { key: `g:${target.id}`, mode: target.mode };
  if (source.kind === 'group') {
    const group = findGroupOf(layout, target.id);
    if (group) return { key: `g:${group.id}`, mode: target.mode };
  }
  return { key: `s:${target.id}`, mode: target.mode };
}
