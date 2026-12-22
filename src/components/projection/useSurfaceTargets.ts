import { useSurfaceSelection } from '../../hooks/useSurfaceSelection';
import { getBatchTargets } from '../../lib/patternElements';
import { useSurfaces } from '../../store/useSurfaces';
import type { SurfaceConfig } from '../../types/surface';

/**
 * The surfaces the switches and the logo edit, as for screens: the whole multi-selection, or the active one.
 * `updateTargets` writes a setting to all of them, also to one that does not show it in its current mode.
 */
export function useSurfaceTargets() {
  const { surfaces, activeSurface, updateSurface } = useSurfaces();
  const { selectedIds } = useSurfaceSelection();
  const targets = getBatchTargets(surfaces, selectedIds, activeSurface);

  return {
    targets,
    batch: targets.length >= 2,
    updateTargets: (patch: Partial<SurfaceConfig>) => {
      for (const t of targets) updateSurface(t.id, patch);
    },
  };
}
