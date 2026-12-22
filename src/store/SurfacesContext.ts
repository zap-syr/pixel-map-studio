import { createContext } from 'react';
import type { ListSelection } from '../lib/deletion';
import type { SurfaceConfig } from '../types/surface';

export interface SurfacesContextValue {
  surfaces: SurfaceConfig[];
  activeSurface: SurfaceConfig;
  addSurface: () => void;
  /** Adds a copy right after each source and returns the ids of the copies. */
  duplicateSurfaces: (ids: readonly string[]) => string[];
  /** Deletes the surfaces in one undoable step; one surface always stays. */
  removeSurfaces: (ids: readonly string[], listSelection?: ListSelection) => void;
  updateSurface: (id: string, patch: Partial<Omit<SurfaceConfig, 'id'>>) => void;
  selectSurface: (id: string) => void;
}

export const SurfacesContext = createContext<SurfacesContextValue | null>(null);
