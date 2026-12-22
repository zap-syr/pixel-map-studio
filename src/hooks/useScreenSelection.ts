import { useCallback, useMemo } from 'react';
import { resolveSelection, type SelectionChange } from '../lib/screenSelection';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';

/**
 * The multi-selection of the screens list. The stored ids are validated against the live list on every
 * render, so deleted screens and a changed active screen never leave a stale selection behind.
 */
export function useScreenSelection() {
  const { patterns, activePattern, selectPattern } = usePatterns();
  const { selectionIds, anchorId, setSelection } = useScreensUi();

  const allIds = useMemo(() => patterns.map((p) => p.id), [patterns]);
  const selectedIds = useMemo(
    () => resolveSelection(allIds, selectionIds, activePattern.id),
    [allIds, selectionIds, activePattern.id],
  );

  /** Applies the result of a selection gesture: stores the selection and makes its active screen the current one. */
  const apply = useCallback(
    (change: SelectionChange) => {
      setSelection(change.selected, change.anchorId);
      if (change.activeId !== activePattern.id) selectPattern(change.activeId);
    },
    [setSelection, selectPattern, activePattern.id],
  );

  return { allIds, selectedIds, anchorId, activeId: activePattern.id, apply };
}
