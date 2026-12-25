import { createContext } from 'react';
import type { ViewTransform } from '../lib/viewZoom';

/** Pan and zoom of a map; `fitted` while the user has not moved it, so that it keeps fitting. */
export interface OutputsView extends ViewTransform {
  fitted: boolean;
}

/** The split popover of a slice, open over the stage. */
export interface SplitRequest {
  sliceId: string;
  /** The direction asked for in the menu; none takes the one that helps most. */
  axis?: 'column' | 'row';
}

export interface OutputsUiContextValue {
  split: SplitRequest | null;
  openSplit: (request: SplitRequest) => void;
  closeSplit: () => void;
  /** Maps ticked for batch export; always only ids of existing maps. */
  checkedIds: ReadonlySet<string>;
  toggleChecked: (id: string) => void;
  toggleAllChecked: () => void;
  /** Ticks a map, also one that is only about to come back (undo of its deletion). */
  check: (id: string) => void;
  /** "Transparent background" option of the PNG export. */
  transparent: boolean;
  setTransparent: (value: boolean) => void;
  /** Scroll positions of the two lists, restored when they mount again. */
  getLibraryScroll: () => number;
  setLibraryScroll: (top: number) => void;
  getMapListScroll: () => number;
  setMapListScroll: (top: number) => void;
  /** Zoom and pan of a map in this session; the key also carries the project. */
  getView: (key: string) => OutputsView | undefined;
  setView: (key: string, view: OutputsView) => void;
}

/** UI state of the Outputs view that must survive a switch to another view. Not part of the project. */
export const OutputsUiContext = createContext<OutputsUiContextValue | null>(null);
