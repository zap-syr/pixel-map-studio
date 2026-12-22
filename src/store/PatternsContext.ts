import { createContext } from 'react';
import type { ListSelection } from '../lib/deletion';
import type { PatternConfig } from '../types/pattern';
import type { DropTarget, ScreenGroup, ScreenOrderEntry } from '../types/screenGroup';

export interface PatternsContextValue {
  /** Screens in the order of the screens list (groups flattened). */
  patterns: PatternConfig[];
  /** Groups of the screens list; members are `screenIds`. */
  screenGroups: ScreenGroup[];
  /** Top-level rows of the screens list: screens that are in no group, and groups. */
  screenOrder: ScreenOrderEntry[];
  activePattern: PatternConfig;
  addPattern: () => void;
  /** Adds a copy right after the source and returns the id of the copy (null when the source is unknown). */
  duplicatePattern: (id: string) => string | null;
  /** Deletes the screens in one undoable step; `listSelection` is what the list had selected then. */
  removePatterns: (ids: readonly string[], listSelection: ListSelection) => void;
  updatePattern: (id: string, patch: Partial<Omit<PatternConfig, 'id'>>) => void;
  selectPattern: (id: string) => void;
  /** Removes or restores one panel (1-based row/col); `removed` forces the state instead of toggling. */
  togglePanel: (id: string, row: number, col: number, removed?: boolean) => void;
  /** Groups the screens (in list order) under a new group and returns the id of the group. */
  createGroup: (screenIds: string[]) => string;
  /** A blank name is ignored. */
  renameGroup: (id: string, name: string) => void;
  /** Toggles the collapsed flag, or sets it when `collapsed` is given. */
  toggleGroup: (id: string, collapsed?: boolean) => void;
  /** Dissolves the group; its screens stay in the list. */
  ungroup: (id: string) => void;
  /** Moves screens into a group, or before/after a screen or group row. */
  moveScreens: (screenIds: string[], target: DropTarget) => void;
  /** Moves a group row before or after another row. */
  moveGroup: (id: string, target: DropTarget) => void;
}

export const PatternsContext = createContext<PatternsContextValue | null>(null);
