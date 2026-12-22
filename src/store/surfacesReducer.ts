import { nextCopyName } from '../lib/copyName';
import { createDefaultSurface } from '../lib/defaults';
import { nextNumberedName } from '../lib/names';
import { removeKeepingOne } from '../lib/removeKeepingOne';
import type { SurfaceConfig } from '../types/surface';

export interface SurfacesState {
  surfaces: SurfaceConfig[];
  activeSurfaceId: string;
}

export type SurfacesAction =
  /** With `autoName` the reducer names the surface "SURFACE N" (first free N). */
  | { type: 'surfaces/add'; surface: SurfaceConfig; autoName?: boolean }
  /**
   * Inserts a copy (with the id `id`) right after each source and names it "{name} COPY"; the last copy
   * becomes active.
   */
  | { type: 'surfaces/duplicate'; copies: readonly { sourceId: string; id: string }[] }
  | { type: 'surfaces/update'; id: string; patch: Partial<Omit<SurfaceConfig, 'id'>> }
  | { type: 'surfaces/select'; id: string };

/** A project always has a surface, and one of them is active. */
export function ensureSurfaces(surfaces: SurfaceConfig[], activeId: string): SurfacesState {
  const list = surfaces.length > 0 ? surfaces : [createDefaultSurface()];
  const active = list.find((s) => s.id === activeId) ?? list[0];
  return { surfaces: list, activeSurfaceId: active?.id ?? '' };
}

/** At least one surface always stays. */
export function removeSurfaces<S extends SurfacesState>(state: S, ids: readonly string[]): S {
  const next = removeKeepingOne(state.surfaces, state.activeSurfaceId, ids);
  return next.list === state.surfaces ? state : { ...state, surfaces: next.list, activeSurfaceId: next.activeId };
}

export function surfacesReducer<S extends SurfacesState>(state: S, action: SurfacesAction): S {
  switch (action.type) {
    case 'surfaces/add': {
      const surface = action.autoName
        ? { ...action.surface, name: nextNumberedName('SURFACE', state.surfaces.map((s) => s.name)) }
        : action.surface;
      return { ...state, surfaces: [...state.surfaces, surface], activeSurfaceId: surface.id };
    }

    case 'surfaces/duplicate':
      return action.copies.reduce((current, { sourceId, id }) => {
        const index = current.surfaces.findIndex((s) => s.id === sourceId);
        const source = current.surfaces[index];
        if (!source) return current;
        const name = nextCopyName(
          source.name,
          current.surfaces.map((s) => s.name),
        );
        const surfaces = [...current.surfaces];
        surfaces.splice(index + 1, 0, { ...source, projectorNames: { ...source.projectorNames }, id, name });
        return { ...current, surfaces, activeSurfaceId: id };
      }, state);

    case 'surfaces/update':
      return {
        ...state,
        surfaces: state.surfaces.map((s) => (s.id === action.id ? { ...s, ...action.patch } : s)),
      };

    case 'surfaces/select':
      return state.surfaces.some((s) => s.id === action.id) ? { ...state, activeSurfaceId: action.id } : state;
  }
}
