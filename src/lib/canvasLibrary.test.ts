import { describe, expect, it } from 'vitest';
import type { ScreenGroup, ScreenOrderEntry } from '../types/screenGroup';
import {
  buildLibraryRows,
  formatScreenCount,
  getUnplacedMembers,
  layoutGroupRow,
  type LibraryRow,
} from './canvasLibrary';
import { createDefaultPattern } from './defaults';

const a = createDefaultPattern({ id: 'a', screenName: 'A' });
const b = createDefaultPattern({ id: 'b', screenName: 'B' });
const c = createDefaultPattern({ id: 'c', screenName: 'C' });
const d = createDefaultPattern({ id: 'd', screenName: 'D' });
const patterns = [a, b, c, d];

const order: ScreenOrderEntry[] = [
  { type: 'screen', id: 'a' },
  { type: 'group', id: 'g1' },
  { type: 'group', id: 'g2' },
  { type: 'screen', id: 'd' },
];

function groups(collapsed = false): ScreenGroup[] {
  return [
    { id: 'g1', name: 'Wings', collapsed, screenIds: ['b', 'c'] },
    { id: 'g2', name: 'Spare', collapsed, screenIds: [] },
  ];
}

/** Compact picture of the rows: "a G(g1:2) b* c ...", `*` marks a placed screen. */
function show(rows: LibraryRow[]): string {
  return rows
    .map((r) => {
      if (r.kind === 'screen') return `${r.pattern.id}${r.placed ? '*' : ''}${r.grouped ? '^' : ''}`;
      if (r.kind === 'group') return `G(${r.group.id}:${r.memberCount}/${r.unplacedIds.length})`;
      return `E(${r.groupId})`;
    })
    .join(' ');
}

describe('formatScreenCount', () => {
  it('pluralizes', () => {
    expect(formatScreenCount(0)).toBe('0 screens');
    expect(formatScreenCount(1)).toBe('1 screen');
    expect(formatScreenCount(2)).toBe('2 screens');
  });
});

describe('buildLibraryRows', () => {
  it('lists top-level screens and groups with their members in list order', () => {
    const rows = buildLibraryRows(patterns, groups(), order, new Set());
    expect(show(rows)).toBe('a G(g1:2/2) b^ c^ G(g2:0/0) E(g2) d');
  });

  it('marks the screens that are on the canvas and counts the unplaced members', () => {
    const rows = buildLibraryRows(patterns, groups(), order, new Set(['a', 'c']));
    expect(show(rows)).toBe('a* G(g1:2/1) b^ c*^ G(g2:0/0) E(g2) d');
  });

  it('leaves out the members of collapsed groups but keeps their counts', () => {
    const rows = buildLibraryRows(patterns, groups(true), order, new Set(['b']));
    expect(show(rows)).toBe('a G(g1:2/1) G(g2:0/0) d');
  });

  it('ignores unknown screens and groups', () => {
    const rows = buildLibraryRows(
      patterns,
      groups(),
      [{ type: 'screen', id: 'x' }, { type: 'group', id: 'nope' }, { type: 'screen', id: 'a' }],
      new Set(),
    );
    expect(show(rows)).toBe('a');
  });
});

describe('getUnplacedMembers', () => {
  it('returns the members that are not placed, in list order', () => {
    const group: ScreenGroup = { id: 'g', name: 'G', collapsed: false, screenIds: ['c', 'a', 'b', 'gone'] };
    expect(getUnplacedMembers(group, patterns, new Set(['a'])).map((p) => p.id)).toEqual(['c', 'b']);
  });

  it('returns nothing when every member is placed or the group is empty', () => {
    const group: ScreenGroup = { id: 'g', name: 'G', collapsed: false, screenIds: ['a'] };
    expect(getUnplacedMembers(group, patterns, new Set(['a']))).toEqual([]);
    expect(getUnplacedMembers({ ...group, screenIds: [] }, patterns, new Set())).toEqual([]);
  });
});

describe('layoutGroupRow', () => {
  it('puts the screens side by side from the origin with aligned top edges', () => {
    const row = layoutGroupRow(
      [
        { patternId: 'a', width: 200, height: 100 },
        { patternId: 'b', width: 50, height: 300 },
        { patternId: 'c', width: 100, height: 100 },
      ],
      { x: 10, y: -20 },
    );
    expect(row.entries).toEqual([
      { patternId: 'a', x: 10, y: -20 },
      { patternId: 'b', x: 210, y: -20 },
      { patternId: 'c', x: 260, y: -20 },
    ]);
    expect(row.width).toBe(350);
    expect(row.height).toBe(300);
  });

  it('handles an empty list', () => {
    expect(layoutGroupRow([], { x: 5, y: 5 })).toEqual({ width: 0, height: 0, entries: [] });
  });
});
