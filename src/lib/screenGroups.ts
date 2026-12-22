import type { DropTarget, ScreenGroup, ScreenLayout, ScreenOrderEntry } from '../types/screenGroup';

/**
 * Pure operations on the arrangement of the screens list: top-level rows (screens and groups) and
 * group members. The operations never touch the screens themselves; the store keeps the `patterns`
 * array in the flattened order (`flattenLayout`) so that exports and the PDF follow the list.
 */

export const MAX_GROUP_NAME_LENGTH = 100;

/** A layout without groups: every screen is a top-level row. */
export function createFlatLayout(screenIds: readonly string[]): ScreenLayout {
  return { groups: [], order: screenIds.map((id) => ({ type: 'screen', id })) };
}

/** Screen ids in list order: top-level rows, with the members of a group in place of the group row. */
export function flattenLayout(layout: ScreenLayout): string[] {
  const groups = new Map(layout.groups.map((g) => [g.id, g]));
  const out: string[] = [];
  for (const entry of layout.order) {
    if (entry.type === 'screen') out.push(entry.id);
    else out.push(...(groups.get(entry.id)?.screenIds ?? []));
  }
  return out;
}

/** Screen ids that are visible in the list: members of collapsed groups are left out. */
export function getVisibleScreenIds(layout: ScreenLayout): string[] {
  const groups = new Map(layout.groups.map((g) => [g.id, g]));
  const out: string[] = [];
  for (const entry of layout.order) {
    if (entry.type === 'screen') out.push(entry.id);
    else {
      const group = groups.get(entry.id);
      if (group && !group.collapsed) out.push(...group.screenIds);
    }
  }
  return out;
}

/**
 * Sorts items (with an `id`) into the list order; items missing from the layout keep their relative
 * order at the end. Returns the same array when it is already in order.
 */
export function sortByLayout<T extends { id: string }>(items: T[], layout: ScreenLayout): T[] {
  const rank = new Map(flattenLayout(layout).map((id, i) => [id, i]));
  const last = items.length + 1;
  const sorted = [...items].sort((a, b) => (rank.get(a.id) ?? last) - (rank.get(b.id) ?? last));
  return sorted.every((item, i) => item === items[i]) ? items : sorted;
}

/** Default name for a new group: "Group N" with the smallest N that is not used yet. */
export function nextGroupName(groups: readonly ScreenGroup[]): string {
  const used = new Set(groups.map((g) => g.name));
  let n = 1;
  while (used.has(`Group ${n}`)) n++;
  return `Group ${n}`;
}

export function findGroupOf(layout: ScreenLayout, screenId: string): ScreenGroup | undefined {
  return layout.groups.find((g) => g.screenIds.includes(screenId));
}

/**
 * Repairs a layout against the existing screens: unknown screens are dropped, duplicates removed,
 * screens and groups that are missing from the order are appended. Empty groups are kept.
 */
export function normalizeLayout(screenIds: readonly string[], layout: ScreenLayout): ScreenLayout {
  const known = new Set(screenIds);
  const placed = new Set<string>();

  const groupIds = new Set<string>();
  const groups: ScreenGroup[] = [];
  for (const group of layout.groups) {
    if (groupIds.has(group.id)) continue;
    groupIds.add(group.id);
    const members = group.screenIds.filter((id) => {
      if (!known.has(id) || placed.has(id)) return false;
      placed.add(id);
      return true;
    });
    groups.push({ ...group, screenIds: members });
  }

  const inOrder = new Set<string>();
  const order: ScreenOrderEntry[] = [];
  for (const entry of layout.order) {
    if (entry.type === 'group') {
      if (!groupIds.has(entry.id) || inOrder.has(`g:${entry.id}`)) continue;
      inOrder.add(`g:${entry.id}`);
      order.push({ type: 'group', id: entry.id });
    } else {
      if (!known.has(entry.id) || placed.has(entry.id)) continue;
      placed.add(entry.id);
      order.push({ type: 'screen', id: entry.id });
    }
  }
  for (const group of groups) {
    if (!inOrder.has(`g:${group.id}`)) order.push({ type: 'group', id: group.id });
  }
  for (const id of screenIds) {
    if (!placed.has(id)) {
      placed.add(id);
      order.push({ type: 'screen', id });
    }
  }
  return { groups, order };
}

/** Removes the screens from the top-level rows and from every group (groups stay, even if empty). */
function detach(layout: ScreenLayout, ids: ReadonlySet<string>): ScreenLayout {
  return {
    groups: layout.groups.map((g) => (g.screenIds.some((id) => ids.has(id)) ? { ...g, screenIds: g.screenIds.filter((id) => !ids.has(id)) } : g)),
    order: layout.order.filter((e) => !(e.type === 'screen' && ids.has(e.id))),
  };
}

function updateGroup(layout: ScreenLayout, id: string, fn: (g: ScreenGroup) => ScreenGroup): ScreenLayout {
  if (!layout.groups.some((g) => g.id === id)) return layout;
  return { ...layout, groups: layout.groups.map((g) => (g.id === id ? fn(g) : g)) };
}

function insertAt<T>(list: readonly T[], index: number, items: readonly T[]): T[] {
  return [...list.slice(0, index), ...items, ...list.slice(index)];
}

/**
 * Adds a new screen to the layout right after `afterId` (inside its group, which is expanded),
 * or at the end of the list when `afterId` is missing or unknown.
 */
export function addScreenToLayout(layout: ScreenLayout, id: string, afterId?: string): ScreenLayout {
  if (flattenLayout(layout).includes(id)) return layout;
  const group = afterId ? findGroupOf(layout, afterId) : undefined;
  if (group && afterId) {
    return updateGroup(layout, group.id, (g) => ({
      ...g,
      collapsed: false,
      screenIds: insertAt(g.screenIds, g.screenIds.indexOf(afterId) + 1, [id]),
    }));
  }
  const entry: ScreenOrderEntry = { type: 'screen', id };
  const index = afterId ? layout.order.findIndex((e) => e.type === 'screen' && e.id === afterId) : -1;
  return { ...layout, order: index === -1 ? [...layout.order, entry] : insertAt(layout.order, index + 1, [entry]) };
}

/**
 * Creates a group from the given screens (in list order). The group takes the place of the first
 * of them; screens leave their previous groups, which stay even if they become empty.
 */
export function createGroup(layout: ScreenLayout, groupId: string, name: string, screenIds: readonly string[]): ScreenLayout {
  if (layout.groups.some((g) => g.id === groupId)) return layout;
  const wanted = new Set(screenIds);
  const members = flattenLayout(layout).filter((id) => wanted.has(id));
  if (members.length === 0) return layout;
  const moving = new Set(members);

  const groups = new Map(layout.groups.map((g) => [g.id, g]));
  const hasMoving = (e: ScreenOrderEntry): boolean =>
    e.type === 'screen' ? moving.has(e.id) : (groups.get(e.id)?.screenIds.some((id) => moving.has(id)) ?? false);
  const first = layout.order.findIndex(hasMoving);

  const group: ScreenGroup = { id: groupId, name: name.slice(0, MAX_GROUP_NAME_LENGTH), collapsed: false, screenIds: members };
  const withGroup: ScreenLayout = {
    groups: layout.groups,
    order: insertAt(layout.order, first === -1 ? layout.order.length : first, [{ type: 'group', id: groupId }]),
  };
  const detached = detach(withGroup, moving);
  return { ...detached, groups: [...detached.groups, group] };
}

/** Renames a group; a blank name is ignored. */
export function renameGroup(layout: ScreenLayout, id: string, name: string): ScreenLayout {
  const next = name.trim().slice(0, MAX_GROUP_NAME_LENGTH);
  if (next === '') return layout;
  return updateGroup(layout, id, (g) => (g.name === next ? g : { ...g, name: next }));
}

/** Collapses or expands a group; without `collapsed` the state is toggled. */
export function setGroupCollapsed(layout: ScreenLayout, id: string, collapsed?: boolean): ScreenLayout {
  return updateGroup(layout, id, (g) => {
    const next = collapsed ?? !g.collapsed;
    return next === g.collapsed ? g : { ...g, collapsed: next };
  });
}

/** Dissolves a group: its screens stay in the list, in place of the group row. */
export function ungroup(layout: ScreenLayout, id: string): ScreenLayout {
  const group = layout.groups.find((g) => g.id === id);
  if (!group) return layout;
  const rows: ScreenOrderEntry[] = group.screenIds.map((sid) => ({ type: 'screen', id: sid }));
  const index = layout.order.findIndex((e) => e.type === 'group' && e.id === id);
  const order = index === -1 ? [...layout.order, ...rows] : [...layout.order.slice(0, index), ...rows, ...layout.order.slice(index + 1)];
  return { groups: layout.groups.filter((g) => g.id !== id), order };
}

/**
 * Moves screens (kept in their list order) next to a target row:
 * - `into` a group: appended to it, the group is expanded
 * - before or after a screen: placed there, inside the target's group if it has one
 * - before or after a group: placed at the top level next to the group row
 * Dropping onto one of the moved screens, or onto an unknown row, changes nothing.
 */
export function moveScreens(layout: ScreenLayout, screenIds: readonly string[], target: DropTarget): ScreenLayout {
  const flat = flattenLayout(layout);
  const wanted = new Set(screenIds);
  const moving = flat.filter((id) => wanted.has(id));
  if (moving.length === 0) return layout;
  const movingSet = new Set(moving);

  if (target.type === 'screen' && (movingSet.has(target.id) || !flat.includes(target.id))) return layout;
  if (target.type === 'group' && !layout.groups.some((g) => g.id === target.id)) return layout;

  const base = detach(layout, movingSet);

  if (target.type === 'group' && target.mode === 'into') {
    return updateGroup(base, target.id, (g) => ({ ...g, collapsed: false, screenIds: [...g.screenIds, ...moving] }));
  }

  const after = target.mode !== 'before';
  if (target.type === 'screen') {
    const group = findGroupOf(base, target.id);
    if (group) {
      return updateGroup(base, group.id, (g) => {
        const at = g.screenIds.indexOf(target.id);
        return { ...g, collapsed: false, screenIds: insertAt(g.screenIds, after ? at + 1 : at, moving) };
      });
    }
  }

  const rows: ScreenOrderEntry[] = moving.map((id) => ({ type: 'screen', id }));
  const at = base.order.findIndex((e) => e.type === target.type && e.id === target.id);
  if (at === -1) return layout;
  return { ...base, order: insertAt(base.order, after ? at + 1 : at, rows) };
}

/**
 * Moves a group row before or after a target row. Dropping onto a screen inside a group counts as
 * dropping onto that group's row; dropping a group onto itself or into a group does nothing.
 */
export function moveGroup(layout: ScreenLayout, groupId: string, target: DropTarget): ScreenLayout {
  if (target.mode === 'into' || !layout.groups.some((g) => g.id === groupId)) return layout;

  let ref: ScreenOrderEntry;
  if (target.type === 'screen') {
    const group = findGroupOf(layout, target.id);
    ref = group ? { type: 'group', id: group.id } : { type: 'screen', id: target.id };
  } else {
    ref = { type: 'group', id: target.id };
  }
  if (ref.type === 'group' && ref.id === groupId) return layout;

  const order = layout.order.filter((e) => !(e.type === 'group' && e.id === groupId));
  const at = order.findIndex((e) => e.type === ref.type && e.id === ref.id);
  if (at === -1) return layout;
  return { ...layout, order: insertAt(order, target.mode === 'before' ? at : at + 1, [{ type: 'group', id: groupId }]) };
}
