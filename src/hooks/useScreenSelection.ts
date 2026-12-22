import { useMemo } from 'react';
import { getVisibleScreenIds } from '../lib/screenGroups';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import { useListSelection } from './useListSelection';

/**
 * The multi-selection of the screens list. Screens hidden in a collapsed group are never part of it, so
 * actions never touch them.
 */
export function useScreenSelection() {
  const { patterns, activePattern, screenGroups, screenOrder, selectPattern } = usePatterns();
  const { selectionIds, anchorId, selectionFor, setSelection } = useScreensUi();

  const allIds = useMemo(() => patterns.map((p) => p.id), [patterns]);
  const visibleIds = useMemo(
    () => getVisibleScreenIds({ groups: screenGroups, order: screenOrder }),
    [screenGroups, screenOrder],
  );

  return useListSelection({
    allIds,
    visibleIds,
    activeId: activePattern.id,
    selectActive: selectPattern,
    selectionIds,
    anchorId,
    selectionFor,
    setSelection,
  });
}
