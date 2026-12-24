import { createContext } from 'react';
import type { SidebarScroll } from '../lib/sidebarScroll';

/** Zoom and pan of the generator preview, chosen by the user. */
export interface PreviewViewState {
  x: number;
  y: number;
  scale: number;
}

/** A manual preview view; only valid while `key` matches the current screen and grid size. */
export interface ManualPreviewView {
  key: string;
  view: PreviewViewState;
}

/** Sections of the Screens sidebar that can be collapsed. */
export type ScreensSectionId = 'settings' | 'elements';

export interface ScreensUiContextValue {
  /** Multi-selection of the screens list (stored ids; use `resolveSelection` before reading). */
  selectionIds: readonly string[];
  /** Anchor of Shift+click ranges. */
  anchorId: string | null;
  /** The active screen the stored selection belongs to; a different active screen makes the set stale. */
  selectionFor: string | null;
  setSelection: (selected: readonly string[], anchorId: string | null, activeId: string) => void;
  /** Scroll position of the screens list, restored when the list mounts again. */
  /** Null until the list was scrolled: there is nothing to restore then. */
  getListScroll: () => number | null;
  setListScroll: (top: number) => void;
  /** Scroll position of the whole sidebar column, restored like that of the list. */
  getSidebarScroll: () => SidebarScroll;
  setSidebarScroll: (scroll: SidebarScroll) => void;
  /** Collapsed state of the sidebar sections. */
  collapsed: Readonly<Record<ScreensSectionId, boolean>>;
  toggleSection: (id: ScreensSectionId) => void;
  /**
   * Preview zoom and pan, kept in a ref inside the provider instead of state: the preview writes to it on
   * every wheel step, and nothing but the preview itself needs to re-render. The preview reads it again when
   * it mounts.
   */
  getPreviewView: () => ManualPreviewView | null;
  setPreviewView: (view: ManualPreviewView | null) => void;
}

/**
 * UI state of the Screens view that must survive a switch to the Canvas view and back. The sidebar and
 * the preview unmount on a switch (konva is lazy and the Canvas view is a different tree), so this state
 * lives above them. It is not part of the project and is never saved.
 */
export const ScreensUiContext = createContext<ScreensUiContextValue | null>(null);
