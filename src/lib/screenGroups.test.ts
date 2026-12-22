import { describe, expect, it } from 'vitest';
import type { ScreenLayout } from '../types/screenGroup';
import {
  addScreenToLayout,
  createFlatLayout,
  createGroup,
  findGroupOf,
  flattenLayout,
  getVisibleScreenIds,
  moveGroup,
  moveScreens,
  nextGroupName,
  normalizeLayout,
  renameGroup,
  setGroupCollapsed,
  sortByLayout,
  ungroup,
} from './screenGroups';

/** a, [g1: b, c], d, [g2: empty], e */
function sample(): ScreenLayout {
  return {
    groups: [
      { id: 'g1', name: 'Wings', collapsed: false, screenIds: ['b', 'c'] },
      { id: 'g2', name: 'Spare', collapsed: false, screenIds: [] },
    ],
    order: [
      { type: 'screen', id: 'a' },
      { type: 'group', id: 'g1' },
      { type: 'screen', id: 'd' },
      { type: 'group', id: 'g2' },
      { type: 'screen', id: 'e' },
    ],
  };
}

/** Compact picture of a layout: "a [g1: b c] d [g2:] e". */
function show(layout: ScreenLayout): string {
  const groups = new Map(layout.groups.map((g) => [g.id, g]));
  return layout.order
    .map((e) => (e.type === 'screen' ? e.id : `[${e.id}:${(groups.get(e.id)?.screenIds ?? []).map((s) => ` ${s}`).join('')}]`))
    .join(' ');
}

describe('layout basics', () => {
  it('flattens groups in place and lists only visible screens of expanded groups', () => {
    const layout = sample();
    expect(flattenLayout(layout)).toEqual(['a', 'b', 'c', 'd', 'e']);
    const collapsed = setGroupCollapsed(layout, 'g1', true);
    expect(getVisibleScreenIds(collapsed)).toEqual(['a', 'd', 'e']);
    expect(flattenLayout(collapsed)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('builds a flat layout and finds the group of a screen', () => {
    expect(show(createFlatLayout(['a', 'b']))).toBe('a b');
    expect(findGroupOf(sample(), 'c')?.id).toBe('g1');
    expect(findGroupOf(sample(), 'a')).toBeUndefined();
  });

  it('sorts items into list order and keeps the array when already sorted', () => {
    const items = [{ id: 'e' }, { id: 'a' }, { id: 'x' }, { id: 'c' }];
    expect(sortByLayout(items, sample()).map((i) => i.id)).toEqual(['a', 'c', 'e', 'x']);
    const sorted = [{ id: 'a' }, { id: 'b' }];
    expect(sortByLayout(sorted, sample())).toBe(sorted);
  });

  it('names new groups with the smallest free number', () => {
    expect(nextGroupName([])).toBe('Group 1');
    expect(nextGroupName([{ id: 'x', name: 'Group 1', collapsed: false, screenIds: [] }])).toBe('Group 2');
    expect(nextGroupName([{ id: 'x', name: 'Group 2', collapsed: false, screenIds: [] }])).toBe('Group 1');
  });
});

describe('normalizeLayout', () => {
  it('drops unknown screens and duplicates, keeps empty groups', () => {
    const layout: ScreenLayout = {
      groups: [
        { id: 'g1', name: 'G', collapsed: false, screenIds: ['b', 'ghost', 'b'] },
        { id: 'g1', name: 'Dup', collapsed: false, screenIds: ['a'] },
      ],
      order: [
        { type: 'screen', id: 'a' },
        { type: 'screen', id: 'a' },
        { type: 'screen', id: 'b' },
        { type: 'group', id: 'g1' },
        { type: 'group', id: 'nope' },
      ],
    };
    const result = normalizeLayout(['a', 'b'], layout);
    // b is in the group, so its top-level row is dropped
    expect(show(result)).toBe('a [g1: b]');
    expect(result.groups).toHaveLength(1);
  });

  it('appends screens and groups that the order does not mention', () => {
    const result = normalizeLayout(['a', 'b', 'c'], {
      groups: [{ id: 'g', name: 'G', collapsed: false, screenIds: ['c'] }],
      order: [{ type: 'screen', id: 'b' }],
    });
    expect(show(result)).toBe('b [g: c] a');
  });

  it('prunes removed screens but keeps the group', () => {
    const result = normalizeLayout(['a', 'b', 'd', 'e'], sample());
    expect(show(result)).toBe('a [g1: b] d [g2:] e');
  });
});

describe('addScreenToLayout', () => {
  it('inserts after a top-level screen', () => {
    expect(show(addScreenToLayout(sample(), 'n', 'a'))).toBe('a n [g1: b c] d [g2:] e');
  });

  it('inserts after a grouped screen, inside the group, and expands it', () => {
    const layout = setGroupCollapsed(sample(), 'g1', true);
    const result = addScreenToLayout(layout, 'n', 'b');
    expect(show(result)).toBe('a [g1: b n c] d [g2:] e');
    expect(result.groups[0]?.collapsed).toBe(false);
  });

  it('appends at the end without an anchor or with an unknown one, and ignores known ids', () => {
    expect(show(addScreenToLayout(sample(), 'n'))).toBe('a [g1: b c] d [g2:] e n');
    expect(show(addScreenToLayout(sample(), 'n', 'zzz'))).toBe('a [g1: b c] d [g2:] e n');
    expect(addScreenToLayout(sample(), 'a')).toEqual(sample());
  });
});

describe('createGroup', () => {
  it('takes the place of the first grouped screen and keeps list order', () => {
    const result = createGroup(sample(), 'g3', 'New', ['e', 'd']);
    expect(show(result)).toBe('a [g1: b c] [g3: d e] [g2:]');
    expect(result.groups.find((g) => g.id === 'g3')).toMatchObject({ name: 'New', collapsed: false });
  });

  it('moves screens out of their previous group (which may become empty)', () => {
    const result = createGroup(sample(), 'g3', 'New', ['b', 'c']);
    expect(show(result)).toBe('a [g3: b c] [g1:] d [g2:] e');
  });

  it('puts the new group where the earliest screen (or its group) was', () => {
    const result = createGroup(sample(), 'g3', 'New', ['c', 'e']);
    // c lives in g1, so the new group takes g1's place; g1 keeps b
    expect(show(result)).toBe('a [g3: c e] [g1: b] d [g2:]');
  });

  it('ignores unknown screens, an empty selection and a taken group id', () => {
    expect(createGroup(sample(), 'g3', 'X', ['ghost'])).toEqual(sample());
    expect(createGroup(sample(), 'g3', 'X', [])).toEqual(sample());
    expect(createGroup(sample(), 'g1', 'X', ['a'])).toEqual(sample());
  });
});

describe('renameGroup, setGroupCollapsed, ungroup', () => {
  it('renames, ignoring blank names and trimming', () => {
    expect(renameGroup(sample(), 'g1', '  Side IMAG ').groups[0]?.name).toBe('Side IMAG');
    expect(renameGroup(sample(), 'g1', '   ')).toEqual(sample());
    expect(renameGroup(sample(), 'nope', 'X')).toEqual(sample());
  });

  it('toggles or sets the collapsed flag', () => {
    const toggled = setGroupCollapsed(sample(), 'g1');
    expect(toggled.groups[0]?.collapsed).toBe(true);
    expect(setGroupCollapsed(toggled, 'g1').groups[0]?.collapsed).toBe(false);
    expect(setGroupCollapsed(sample(), 'g1', false)).toEqual(sample());
  });

  it('ungroup keeps the screens in place of the group row', () => {
    expect(show(ungroup(sample(), 'g1'))).toBe('a b c d [g2:] e');
    expect(show(ungroup(sample(), 'g2'))).toBe('a [g1: b c] d e');
    expect(ungroup(sample(), 'nope')).toEqual(sample());
  });
});

describe('moveScreens', () => {
  it('moves before and after top-level screens', () => {
    expect(show(moveScreens(sample(), ['e'], { type: 'screen', id: 'a', mode: 'before' }))).toBe('e a [g1: b c] d [g2:]');
    expect(show(moveScreens(sample(), ['a'], { type: 'screen', id: 'd', mode: 'after' }))).toBe('[g1: b c] d a [g2:] e');
  });

  it('moves into a group (appended, group expanded) and into an empty group', () => {
    const collapsed = setGroupCollapsed(sample(), 'g1', true);
    const result = moveScreens(collapsed, ['a'], { type: 'group', id: 'g1', mode: 'into' });
    expect(show(result)).toBe('[g1: b c a] d [g2:] e');
    expect(result.groups[0]?.collapsed).toBe(false);
    expect(show(moveScreens(sample(), ['e'], { type: 'group', id: 'g2', mode: 'into' }))).toBe('a [g1: b c] d [g2: e]');
  });

  it('dropping next to a grouped screen puts the screen into that group at that spot', () => {
    expect(show(moveScreens(sample(), ['a'], { type: 'screen', id: 'c', mode: 'before' }))).toBe('[g1: b a c] d [g2:] e');
    expect(show(moveScreens(sample(), ['a'], { type: 'screen', id: 'c', mode: 'after' }))).toBe('[g1: b c a] d [g2:] e');
  });

  it('reorders inside a group', () => {
    expect(show(moveScreens(sample(), ['c'], { type: 'screen', id: 'b', mode: 'before' }))).toBe('a [g1: c b] d [g2:] e');
  });

  it('moves a screen out of a group next to a group row', () => {
    expect(show(moveScreens(sample(), ['b'], { type: 'group', id: 'g1', mode: 'before' }))).toBe('a b [g1: c] d [g2:] e');
    expect(show(moveScreens(sample(), ['b'], { type: 'group', id: 'g1', mode: 'after' }))).toBe('a [g1: c] b d [g2:] e');
  });

  it('moves several screens at once in list order', () => {
    expect(show(moveScreens(sample(), ['e', 'a'], { type: 'screen', id: 'd', mode: 'after' }))).toBe('[g1: b c] d a e [g2:]');
  });

  it('is a no-op for a drop onto a moved screen, an unknown row or unknown screens', () => {
    expect(moveScreens(sample(), ['a', 'd'], { type: 'screen', id: 'd', mode: 'before' })).toEqual(sample());
    expect(moveScreens(sample(), ['a'], { type: 'screen', id: 'zzz', mode: 'before' })).toEqual(sample());
    expect(moveScreens(sample(), ['a'], { type: 'group', id: 'zzz', mode: 'into' })).toEqual(sample());
    expect(moveScreens(sample(), ['zzz'], { type: 'screen', id: 'a', mode: 'before' })).toEqual(sample());
  });

  it('never loses or duplicates a screen', () => {
    const result = moveScreens(sample(), ['c', 'a'], { type: 'group', id: 'g2', mode: 'into' });
    expect([...flattenLayout(result)].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

describe('moveGroup', () => {
  it('moves a group row before and after other rows', () => {
    expect(show(moveGroup(sample(), 'g1', { type: 'screen', id: 'e', mode: 'after' }))).toBe('a d [g2:] e [g1: b c]');
    expect(show(moveGroup(sample(), 'g2', { type: 'group', id: 'g1', mode: 'before' }))).toBe('a [g2:] [g1: b c] d e');
  });

  it('treats a drop onto a grouped screen as a drop onto its group row', () => {
    expect(show(moveGroup(sample(), 'g2', { type: 'screen', id: 'c', mode: 'before' }))).toBe('a [g2:] [g1: b c] d e');
  });

  it('ignores a drop onto itself, into a group and unknown rows', () => {
    expect(moveGroup(sample(), 'g1', { type: 'group', id: 'g1', mode: 'after' })).toEqual(sample());
    expect(moveGroup(sample(), 'g1', { type: 'screen', id: 'b', mode: 'after' })).toEqual(sample());
    expect(moveGroup(sample(), 'g1', { type: 'group', id: 'g2', mode: 'into' })).toEqual(sample());
    expect(moveGroup(sample(), 'g1', { type: 'screen', id: 'zzz', mode: 'before' })).toEqual(sample());
    expect(moveGroup(sample(), 'nope', { type: 'screen', id: 'a', mode: 'before' })).toEqual(sample());
  });
});
