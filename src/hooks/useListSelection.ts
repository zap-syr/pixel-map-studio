import { useCallback, useEffect, useMemo } from 'react';
import { getEffectiveSelection, resolveSelection, type SelectionChange } from '../lib/screenSelection';

export interface StoredListSelection {
  selectionIds: readonly string[];
  /** Anchor of Shift+click ranges. */
  anchorId: string | null;
  /** The active item the stored selection belongs to; a different active item makes the set stale. */
  selectionFor: string | null;
  setSelection: (selected: readonly string[], anchorId: string | null, activeId: string) => void;
}

interface ListSelectionOptions extends StoredListSelection {
  allIds: readonly string[];
  /** The ids that have a row on screen (all of them in a flat list). */
  visibleIds: readonly string[];
  activeId: string;
  selectActive: (id: string) => void;
}

/**
 * The multi-selection of a sidebar list. The stored ids are validated against the live list on every
 * render, so deleted items never stay selected. A set that was stored for another active item (it changed
 * outside the list: add, duplicate, delete, open project) is dropped for good, so it cannot come back when
 * that item becomes active again. `selectedIds` holds only items that are visible in the list.
 */
export function useListSelection({
  allIds,
  visibleIds,
  activeId,
  selectActive,
  selectionIds,
  anchorId,
  selectionFor,
  setSelection,
}: ListSelectionOptions) {
  const selectedIds = useMemo(
    () => getEffectiveSelection(resolveSelection(allIds, selectionIds, activeId, selectionFor), visibleIds, activeId),
    [allIds, selectionIds, activeId, selectionFor, visibleIds],
  );

  // Forget a set that belongs to a previous active item (idempotent: safe in every component using the hook)
  useEffect(() => {
    if (selectionFor !== activeId && selectionIds.length > 0) setSelection([], null, activeId);
  }, [selectionFor, selectionIds, activeId, setSelection]);

  /** Applies the result of a selection gesture: stores the selection and makes its active item the current one. */
  const apply = useCallback(
    (change: SelectionChange) => {
      setSelection(change.selected, change.anchorId, change.activeId);
      if (change.activeId !== activeId) selectActive(change.activeId);
    },
    [setSelection, selectActive, activeId],
  );

  return { allIds, visibleIds, selectedIds, anchorId, activeId, apply };
}
