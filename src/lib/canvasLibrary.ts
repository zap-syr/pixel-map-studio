import type { PatternConfig } from '../types/pattern';
import type { ScreenGroup, ScreenOrderEntry } from '../types/screenGroup';
import { formatCount } from './names';

/** "1 screen", "2 screens". */
export function formatScreenCount(count: number): string {
  return formatCount(count, 'screen');
}

/** Members of a group that are not on the canvas yet, in list order; unknown screens are skipped. */
export function getUnplacedMembers(
  group: ScreenGroup,
  patterns: readonly PatternConfig[],
  placedIds: ReadonlySet<string>,
): PatternConfig[] {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  return group.screenIds.flatMap((id) => {
    const pattern = byId.get(id);
    return pattern && !placedIds.has(id) ? [pattern] : [];
  });
}

export interface GroupRowLayout {
  /** Size of the whole row. */
  width: number;
  height: number;
  /** Top-left positions of the screens, in the given order. */
  entries: { patternId: string; x: number; y: number }[];
}

/**
 * Lays screens out side by side in one row (touching, top edges aligned) with the top-left corner of the row
 * at `origin`. Used when a whole group is dropped onto the canvas.
 */
export function layoutGroupRow(
  sizes: readonly { patternId: string; width: number; height: number }[],
  origin: { x: number; y: number },
): GroupRowLayout {
  let x = origin.x;
  let height = 0;
  const entries = sizes.map((s) => {
    const entry = { patternId: s.patternId, x, y: origin.y };
    x += s.width;
    height = Math.max(height, s.height);
    return entry;
  });
  return { width: x - origin.x, height, entries };
}

/** One row of the "Project screens" library of the Canvas view. */
export type LibraryRow =
  | { kind: 'screen'; pattern: PatternConfig; placed: boolean; grouped: boolean }
  | {
      kind: 'group';
      group: ScreenGroup;
      /** Number of member screens (also those hidden by a collapsed group). */
      memberCount: number;
      /** Members that are not on the canvas yet, in list order. */
      unplacedIds: string[];
    }
  | { kind: 'empty-group'; groupId: string };

/**
 * Flat list of the library rows in the order of the screens list: top-level screens, and groups followed by
 * their members (members of collapsed groups are left out). `placedIds` are the ids of the screens that are
 * already on the active canvas.
 */
export function buildLibraryRows(
  patterns: readonly PatternConfig[],
  groups: readonly ScreenGroup[],
  order: readonly ScreenOrderEntry[],
  placedIds: ReadonlySet<string>,
): LibraryRow[] {
  const byId = new Map(patterns.map((p) => [p.id, p]));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const rows: LibraryRow[] = [];

  for (const entry of order) {
    if (entry.type === 'screen') {
      const pattern = byId.get(entry.id);
      if (pattern) rows.push({ kind: 'screen', pattern, placed: placedIds.has(pattern.id), grouped: false });
      continue;
    }
    const group = groupById.get(entry.id);
    if (!group) continue;
    const members = group.screenIds.flatMap((id) => {
      const pattern = byId.get(id);
      return pattern ? [pattern] : [];
    });
    rows.push({
      kind: 'group',
      group,
      memberCount: members.length,
      unplacedIds: members.filter((p) => !placedIds.has(p.id)).map((p) => p.id),
    });
    if (group.collapsed) continue;
    if (members.length === 0) rows.push({ kind: 'empty-group', groupId: group.id });
    for (const pattern of members) {
      rows.push({ kind: 'screen', pattern, placed: placedIds.has(pattern.id), grouped: true });
    }
  }
  return rows;
}
