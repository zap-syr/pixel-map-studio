import { createContext } from 'react';

export interface CanvasUiContextValue {
  /** Canvases ticked for batch export; always only ids of existing canvases. */
  checkedIds: ReadonlySet<string>;
  toggleChecked: (id: string) => void;
  toggleAllChecked: () => void;
  /** Ticks a canvas, also one that is only about to come back (undo of its deletion). */
  check: (id: string) => void;
  /** "Transparent background" option of the PNG export. */
  transparent: boolean;
  setTransparent: (value: boolean) => void;
  /** Scroll position of the "Project screens" library, restored when it mounts again. */
  getLibraryScroll: () => number;
  setLibraryScroll: (top: number) => void;
  /** The same for the Canvases list. */
  getCanvasListScroll: () => number;
  setCanvasListScroll: (top: number) => void;
  /** Zoom and pan of a canvas in this session; the key also carries the project, see InteractiveCanvas. */
  getCanvasView: (key: string) => CanvasView | undefined;
  setCanvasView: (key: string, view: CanvasView) => void;
}

/** Stage transform of the interactive canvas. */
export interface CanvasView {
  x: number;
  y: number;
  scale: number;
}

/**
 * UI state of the Canvas sidebar that must survive a switch to the Screens view and back (the sidebar
 * unmounts on a switch). Not part of the project and never saved.
 */
export const CanvasUiContext = createContext<CanvasUiContextValue | null>(null);
