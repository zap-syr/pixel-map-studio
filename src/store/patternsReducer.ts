import { nextCopyName } from '../lib/copyName';
import { nextNumberedName } from '../lib/names';
import { pruneRemovedPanels, setPanelRemoved } from '../lib/panels';
import type { PatternConfig } from '../types/pattern';

export interface PatternsState {
  patterns: PatternConfig[];
  activeId: string;
}

export type PatternsAction =
  /** With `autoName` the reducer names the screen "SCREEN N" (first free N), so repeated adds cannot collide. */
  | { type: 'add'; pattern: PatternConfig; autoName?: boolean }
  /** `pattern` is the copy to insert; the reducer gives it its name ("{name} COPY", "{name} COPY 2"). */
  | { type: 'duplicate'; sourceId: string; pattern: PatternConfig }
  /** Removes several screens in one step; at least one screen always stays. */
  | { type: 'remove'; ids: readonly string[] }
  | { type: 'update'; id: string; patch: Partial<Omit<PatternConfig, 'id'>> }
  | { type: 'select'; id: string }
  /** Removes or restores one panel (1-based row/col); `removed` forces the state instead of toggling. */
  | { type: 'togglePanel'; id: string; row: number; col: number; removed?: boolean };

function removeOne(state: PatternsState, id: string): PatternsState {
  // The last remaining pattern cannot be removed
  if (state.patterns.length <= 1) return state;
  const index = state.patterns.findIndex((p) => p.id === id);
  if (index === -1) return state;
  const patterns = state.patterns.filter((p) => p.id !== id);
  if (state.activeId !== id) return { ...state, patterns };
  const next = patterns[Math.min(index, patterns.length - 1)];
  return { patterns, activeId: next ? next.id : state.activeId };
}

export function patternsReducer(state: PatternsState, action: PatternsAction): PatternsState {
  switch (action.type) {
    case 'add': {
      const pattern = action.autoName
        ? { ...action.pattern, screenName: nextNumberedName('SCREEN', state.patterns.map((p) => p.screenName)) }
        : action.pattern;
      return { patterns: [...state.patterns, pattern], activeId: pattern.id };
    }

    case 'duplicate': {
      const index = state.patterns.findIndex((p) => p.id === action.sourceId);
      const source = state.patterns[index];
      if (!source) return state;
      const patterns = [...state.patterns];
      // Named here, not by the caller: several duplicates dispatched in one go must see each other
      const screenName = nextCopyName(
        source.screenName,
        state.patterns.map((p) => p.screenName),
      );
      patterns.splice(index + 1, 0, { ...action.pattern, screenName });
      return { patterns, activeId: action.pattern.id };
    }

    case 'remove':
      return action.ids.reduce(removeOne, state);

    case 'update':
      return {
        ...state,
        patterns: state.patterns.map((p) => {
          if (p.id !== action.id) return p;
          const next = { ...p, ...action.patch };
          // Panels outside a shrunk grid are forgotten
          if ('cols' in action.patch || 'rows' in action.patch) {
            next.removedPanels = pruneRemovedPanels(next.removedPanels, next);
          }
          return next;
        }),
      };

    case 'togglePanel':
      return {
        ...state,
        patterns: state.patterns.map((p) =>
          p.id === action.id
            ? { ...p, removedPanels: setPanelRemoved(p.removedPanels, action.row, action.col, p, action.removed) }
            : p,
        ),
      };

    case 'select':
      return state.patterns.some((p) => p.id === action.id) ? { ...state, activeId: action.id } : state;
  }
}
