import { describe, expect, it } from 'vitest';
import type { ScreenGroup, ScreenOrderEntry } from '../types/screenGroup';
import { buildLibraryRows, formatScreenCount, type LibraryRow } from './canvasLibrary';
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
