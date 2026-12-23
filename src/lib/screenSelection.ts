/**
 * Pure rules for the multi-selection in the screens list (desktop conventions: click, Ctrl/Cmd+click,
 * Shift+click range). The selection is UI state, never saved in the project. It always contains the active
 * screen, the one shown in Settings; a selection of one screen means "no multi-selection".
 */

import type { ScreenGroup } from '../types/screenGroup';

/** Result of a selection gesture: the new selection (in list order), the active screen and the range anchor. */
export interface SelectionChange {
  selected: string[];
  activeId: string;
  anchorId: string;
}

/** Items of `allIds` that are in `set`, keeping the list order. */
function inListOrder(allIds: readonly string[], set: ReadonlySet<string>): string[] {
  return allIds.filter((id) => set.has(id));
}

/**
 * The stored selection made valid: unknown screens are dropped and the active screen is always part of it.
 * A stored selection that does not contain the active screen (it changed from elsewhere, for example after
 * "add screen" or "duplicate") collapses to the active screen alone.
 */
export function resolveSelection(
  allIds: readonly string[],
  stored: readonly string[],
  activeId: string,
  storedFor: string | null = activeId,
): string[] {
  // The set was stored while another screen was active: the active screen changed from outside the list
  if (storedFor !== activeId) return [activeId];
  const set = new Set(stored);
  if (!set.has(activeId)) return [activeId];
  const kept = inListOrder(allIds, set);
  return kept.length > 0 ? kept : [activeId];
}

/**
 * The selection the actions work on: only screens that are visible in the list (not inside a collapsed group).
 * When the active screen itself is hidden, only that screen is selected.
 */
export function getEffectiveSelection(
  selected: readonly string[],
  visibleIds: readonly string[],
  activeId: string,
): string[] {
  const visible = new Set(visibleIds);
  if (!visible.has(activeId)) return [activeId];
  return selected.filter((id) => visible.has(id));
}

/** Screens an action on the row `id` applies to: the whole multi-selection when the row is part of it. */
export function getRowTargets(selected: readonly string[], id: string): string[] {
  return selected.length >= 2 && selected.includes(id) ? [...selected] : [id];
}

/**
 * The selection after a group collapses: its screens leave the selection (they are not on screen any more).
 * When the active screen is one of them, it stays active and alone.
 */
export function collapseSelection(selected: readonly string[], activeId: string, memberIds: readonly string[]): string[] {
  if (memberIds.includes(activeId)) return [activeId];
  return selected.filter((id) => !memberIds.includes(id));
}

/** Plain click: only this screen. */
export function selectOnly(id: string): SelectionChange {
  return { selected: [id], activeId: id, anchorId: id };
}

/**
 * Ctrl/Cmd+click or a row checkbox: adds the screen (it becomes active) or removes it. The last selected
 * screen cannot be removed. Removing the active screen makes the first remaining one active.
 */
export function toggleSelection(
  allIds: readonly string[],
  selected: readonly string[],
  activeId: string,
  id: string,
): SelectionChange {
  const set = new Set(selected);
  if (!set.has(id)) {
    set.add(id);
    return { selected: inListOrder(allIds, set), activeId: id, anchorId: id };
  }
  if (set.size <= 1) return { selected: [...selected], activeId, anchorId: id };
  set.delete(id);
  const rest = inListOrder(allIds, set);
  const nextActive = id === activeId ? (rest[0] ?? activeId) : activeId;
  return { selected: rest, activeId: nextActive, anchorId: nextActive };
}

/**
 * Shift+click: the visible screens between the anchor and the clicked one. Without a usable anchor the active
 * screen is used. `additive` (Ctrl+Shift) keeps the current selection and adds the range to it.
 */
export function selectRange(
  allIds: readonly string[],
  visibleIds: readonly string[],
  selected: readonly string[],
  anchorId: string | null,
  activeId: string,
  id: string,
  additive = false,
): SelectionChange {
  const clicked = visibleIds.indexOf(id);
  if (clicked === -1) return selectOnly(id);
  const anchor = anchorId !== null && visibleIds.includes(anchorId) ? anchorId : visibleIds.includes(activeId) ? activeId : id;
  const from = visibleIds.indexOf(anchor);
  const range = visibleIds.slice(Math.min(from, clicked), Math.max(from, clicked) + 1);
  const set = new Set(additive ? [...selected, ...range] : range);
  return { selected: inListOrder(allIds, set), activeId: id, anchorId: anchor };
}

/** Selects several screens at once (a group row was clicked); the first one becomes active. */
export function selectMany(allIds: readonly string[], ids: readonly string[]): SelectionChange | null {
  const wanted = inListOrder(allIds, new Set(ids));
  const first = wanted[0];
  if (first === undefined) return null;
  return { selected: wanted, activeId: first, anchorId: first };
}

/**
 * Ctrl/Cmd+click on a group row or its checkbox: removes its screens from the selection when all of them are
 * in it, otherwise adds them all. When nothing else is selected, only the active screen stays (no box is ticked).
 */
export function toggleMany(
  allIds: readonly string[],
  selected: readonly string[],
  activeId: string,
  ids: readonly string[],
): SelectionChange | null {
  const members = inListOrder(allIds, new Set(ids));
  const first = members[0];
  if (first === undefined) return null;
  const current = new Set(selected);
  const allIn = members.every((id) => current.has(id));
  if (!allIn) {
    for (const id of members) current.add(id);
    return { selected: inListOrder(allIds, current), activeId: first, anchorId: first };
  }
  const outside = selected.filter((id) => !members.includes(id));
  if (outside.length === 0) return selectOnly(activeId);
  const rest = inListOrder(allIds, new Set(outside));
  const nextActive = members.includes(activeId) ? (rest[0] ?? activeId) : activeId;
  return { selected: rest, activeId: nextActive, anchorId: nextActive };
}

/** Select all: every screen, the active one stays active. */
export function selectAll(allIds: readonly string[], activeId: string): SelectionChange {
  return { selected: [...allIds], activeId, anchorId: activeId };
}

/**
 * Select all of the screens list: every screen of the project. `expand` are the collapsed groups that hide some
 * of them; they have to open, so that what is selected is always visible.
 */
export function selectAllScreens(
  allIds: readonly string[],
  groups: readonly ScreenGroup[],
  activeId: string,
): { change: SelectionChange; expand: string[] } {
  return {
    change: selectAll(allIds, activeId),
    expand: groups.filter((g) => g.collapsed && g.screenIds.length > 0).map((g) => g.id),
  };
}

/**
 * Screens a Delete key press removes: the selection, but never everything. When all screens are selected the
 * active one is kept (the list always has at least one screen).
 */
export function getDeletionIds(allIds: readonly string[], selected: readonly string[], activeId: string): string[] {
  if (allIds.length <= 1) return [];
  const ids = selected.filter((id) => allIds.includes(id));
  return ids.length >= allIds.length ? ids.filter((id) => id !== activeId) : ids;
}

/** The screen `delta` rows from the active one among the visible rows (clamped); null when nothing is visible. */
export function stepActive(visibleIds: readonly string[], activeId: string, delta: number): string | null {
  if (visibleIds.length === 0) return null;
  const at = visibleIds.indexOf(activeId);
  const next = at === -1 ? (delta > 0 ? 0 : visibleIds.length - 1) : Math.min(visibleIds.length - 1, Math.max(0, at + delta));
  return visibleIds[next] ?? null;
}

/** State of a "select all" checkbox: nothing, some or all screens selected. A single screen counts as nothing. */
export function getSelectAllState(total: number, selectedCount: number): 'none' | 'some' | 'all' {
  if (total >= 2 && selectedCount >= total) return 'all';
  return selectedCount >= 2 ? 'some' : 'none';
}
