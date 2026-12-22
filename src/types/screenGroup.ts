/** A named, collapsible group of screens in the screens list. */
export interface ScreenGroup {
  id: string;
  name: string;
  collapsed: boolean;
  /** Member screens in list order. A screen belongs to at most one group. */
  screenIds: string[];
}

/** A top-level row of the screens list: a screen that is in no group, or a group. */
export type ScreenOrderEntry = { type: 'screen'; id: string } | { type: 'group'; id: string };

/** Everything that defines how screens are arranged in the list (the screens themselves are `patterns`). */
export interface ScreenLayout {
  groups: ScreenGroup[];
  /** Top-level rows in list order; screens inside groups are not listed here. */
  order: ScreenOrderEntry[];
}

/** Where a dragged row is dropped relative to a target row. */
export type DropMode = 'before' | 'after' | 'into';

export interface DropTarget {
  type: 'screen' | 'group';
  id: string;
  mode: DropMode;
}
