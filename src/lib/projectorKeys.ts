// Identity and choice of projectors. Without imports of the math or the drawing: the UI state that uses it is
// in the initial bundle.
import type { SurfaceConfig } from '../types/surface';

/** One projector of one surface, as the list, the checked set and the DOM know it. */
export function getProjectorKey(surfaceId: string, index: number): string {
  return `${surfaceId}:${index}`;
}

/** Keys of all projectors, in list order. */
export function getProjectorKeys(surfaces: readonly SurfaceConfig[]): string[] {
  return surfaces
    .filter((s) => s.mode === 'projectors')
    .flatMap((s) => Array.from({ length: s.across * s.down }, (_, index) => getProjectorKey(s.id, index)));
}

/** The chosen projector of a surface; a choice that the grid no longer has falls back to the last one. */
export function getSelectedProjector(s: SurfaceConfig, chosen: Readonly<Record<string, number>>): number {
  return Math.max(0, Math.min(chosen[s.id] ?? 0, s.across * s.down - 1));
}

/** Key of the projector shown on the stage; empty when the surface is not split. */
export function getActiveProjectorKey(s: SurfaceConfig, chosen: Readonly<Record<string, number>>): string {
  return s.mode === 'projectors' ? getProjectorKey(s.id, getSelectedProjector(s, chosen)) : '';
}
