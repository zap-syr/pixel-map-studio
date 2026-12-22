import { useMemo } from 'react';
import { useSurfaces } from '../store/useSurfaces';
import { useSurfacesUi } from '../store/useSurfacesUi';
import { useListSelection } from './useListSelection';

/** The multi-selection of the surfaces list, with the same rules as the screens list. */
export function useSurfaceSelection() {
  const { surfaces, activeSurface, selectSurface } = useSurfaces();
  const { selectionIds, anchorId, selectionFor, setSelection } = useSurfacesUi();
  const allIds = useMemo(() => surfaces.map((s) => s.id), [surfaces]);

  return useListSelection({
    allIds,
    visibleIds: allIds,
    activeId: activeSurface.id,
    selectActive: selectSurface,
    selectionIds,
    anchorId,
    selectionFor,
    setSelection,
  });
}
