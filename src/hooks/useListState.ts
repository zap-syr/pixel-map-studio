/** What a row lookup needs, as it is after the next render: for callbacks that run then. */
import { useEffect, useRef } from 'react';
import type { ListState } from '../lib/listRows';
import { usePatterns } from '../store/usePatterns';
import { useSurfaces } from '../store/useSurfaces';

export function useListState() {
  const { activePattern, screenGroups, screenOrder } = usePatterns();
  const { activeSurface } = useSurfaces();
  const state: ListState = {
    activeId: activePattern.id,
    layout: { groups: screenGroups, order: screenOrder },
    activeSurfaceId: activeSurface.id,
  };
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  });
  return latest;
}
