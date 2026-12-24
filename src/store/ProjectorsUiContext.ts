import { createContext } from 'react';
import type { ManualView } from '../hooks/useViewportZoom';
import type { Gap } from '../lib/projectorStage';
import type { SidebarScroll } from '../lib/sidebarScroll';

/** Sections of the Projectors sidebar that can be collapsed. */
export type ProjectorsSectionId = 'blend' | 'lens';

export interface ProjectorsUiContextValue {
  /** Chosen projector by surface id; read it with getSelectedProjector. */
  chosen: Readonly<Record<string, number>>;
  choose: (surfaceId: string, index: number) => void;
  /** Keys of the ticked projectors; only existing ones. */
  checked: ReadonlySet<string>;
  setChecked: (keys: ReadonlySet<string>) => void;
  /** Ids of the collapsed surface groups of the list. */
  closedGroups: ReadonlySet<string>;
  toggleGroup: (surfaceId: string) => void;
  collapsed: Readonly<Record<ProjectorsSectionId, boolean>>;
  toggleSection: (id: ProjectorsSectionId) => void;
  /** Null until the list was scrolled. */
  getListScroll: () => number | null;
  setListScroll: (top: number) => void;
  getSidebarScroll: () => SidebarScroll;
  setSidebarScroll: (scroll: SidebarScroll) => void;
  /** Zoom and pan of the stage, kept in a ref like those of the Surfaces stage. */
  getStageView: () => ProjectorsView | null;
  setStageView: (view: ProjectorsView | null) => void;
}

/** A manual view of the Projectors stage, with the gaps between the outputs it was made with. */
export interface ProjectorsView extends ManualView {
  gap?: Gap;
}

/** UI state of the Projectors view that must survive a switch to another view. It is never saved. */
export const ProjectorsUiContext = createContext<ProjectorsUiContextValue | null>(null);
