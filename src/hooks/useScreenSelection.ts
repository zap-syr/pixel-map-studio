import { useCallback, useEffect, useMemo } from 'react';
import { getVisibleScreenIds } from '../lib/screenGroups';
import { getEffectiveSelection, resolveSelection, type SelectionChange } from '../lib/screenSelection';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';

/**
 * The multi-selection of the screens list. The stored ids are validated against the live list on every
 * render, so deleted screens never stay selected. A set that was stored for another active screen (the active
 * screen changed outside the list: add, duplicate, delete, open project) is dropped for good, so it cannot
 * come back when that screen becomes active again. `selectedIds` holds only screens that are visible in the
 * list, so actions never touch screens hidden in a collapsed group.
 */
export function useScreenSelection() {
  const { patterns, activePattern, screenGroups, screenOrder, selectPattern } = usePatterns();
  const { selectionIds, anchorId, selectionFor, setSelection } = useScreensUi();
  const activeId = activePattern.id;

  const allIds = useMemo(() => patterns.map((p) => p.id), [patterns]);
  const visibleIds = useMemo(
    () => getVisibleScreenIds({ groups: screenGroups, order: screenOrder }),
    [screenGroups, screenOrder],
  );
  const selectedIds = useMemo(
    () => getEffectiveSelection(resolveSelection(allIds, selectionIds, activeId, selectionFor), visibleIds, activeId),
    [allIds, selectionIds, activeId, selectionFor, visibleIds],
  );

  // Forget a set that belongs to a previous active screen (idempotent: safe in every component using the hook)
  useEffect(() => {
    if (selectionFor !== activeId && selectionIds.length > 0) setSelection([], null, activeId);
  }, [selectionFor, selectionIds, activeId, setSelection]);

  /** Applies the result of a selection gesture: stores the selection and makes its active screen the current one. */
  const apply = useCallback(
    (change: SelectionChange) => {
      setSelection(change.selected, change.anchorId, change.activeId);
      if (change.activeId !== activeId) selectPattern(change.activeId);
    },
    [setSelection, selectPattern, activeId],
  );

  return { allIds, visibleIds, selectedIds, anchorId, activeId, apply };
}
