import { createContext } from 'react';
import type { CablingUi } from '../lib/cabling/ui';
import type { SidebarScroll } from '../lib/sidebarScroll';
import type { ViewTransform } from '../lib/viewZoom';

export interface CablingUiContextValue {
  ui: CablingUi;
  updateUi: (update: (ui: CablingUi) => CablingUi) => void;
  /** Zoom and pan of a screen in this session; null while it is the fitted one. */
  getView: (key: string) => ViewTransform | null;
  setView: (key: string, view: ViewTransform | null) => void;
  /** Scroll position of the sidebar, restored when it mounts again. */
  getScroll: () => SidebarScroll;
  setScroll: (scroll: SidebarScroll) => void;
}

/** UI state of the Cabling view that must survive a switch to another view. Not part of the project. */
export const CablingUiContext = createContext<CablingUiContextValue | null>(null);
