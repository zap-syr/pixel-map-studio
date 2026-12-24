import { createContext } from 'react';
import type { StoredListSelection } from '../hooks/useListSelection';
import type { ManualView } from '../hooks/useViewportZoom';
import type { SidebarScroll } from '../lib/sidebarScroll';

/** Sections of the Surfaces sidebar that can be collapsed. */
export type SurfacesSectionId = 'settings' | 'grid' | 'elements';

export interface SurfacesUiContextValue extends StoredListSelection {
  collapsed: Readonly<Record<SurfacesSectionId, boolean>>;
  toggleSection: (id: SurfacesSectionId) => void;
  /** Null until the list was scrolled. */
  getListScroll: () => number | null;
  setListScroll: (top: number) => void;
  getSidebarScroll: () => SidebarScroll;
  setSidebarScroll: (scroll: SidebarScroll) => void;
  /** Zoom and pan of the stage, kept in a ref: nothing but the stage re-renders when it changes. */
  getStageView: () => ManualView | null;
  setStageView: (view: ManualView | null) => void;
}

/**
 * UI state of the Surfaces view that must survive a switch to LED Wall and back, because its sidebar and
 * stage unmount. It is not part of the project and is never saved.
 */
export const SurfacesUiContext = createContext<SurfacesUiContextValue | null>(null);
