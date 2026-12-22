import { useProjectorsUi } from '../store/useProjectorsUi';
import { useSurfaces } from '../store/useSurfaces';
import { useSurfacesUi } from '../store/useSurfacesUi';

/**
 * Makes a surface the active one from the Projectors view, optionally with one of its projectors. The rows
 * ticked in the Surfaces list stay when the surface is one of them (their set belongs to the active surface).
 */
export function useSelectProjector() {
  const { selectSurface } = useSurfaces();
  const { choose } = useProjectorsUi();
  const { selectionIds, anchorId, setSelection } = useSurfacesUi();

  return (surfaceId: string, index?: number) => {
    if (selectionIds.includes(surfaceId)) setSelection(selectionIds, anchorId, surfaceId);
    selectSurface(surfaceId);
    if (index !== undefined) choose(surfaceId, index);
  };
}
