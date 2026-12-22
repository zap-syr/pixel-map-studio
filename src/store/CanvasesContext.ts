import { createContext } from 'react';
import type { CanvasProject } from '../types/canvas';

export interface CanvasesContextValue {
  canvases: CanvasProject[];
  activeCanvas: CanvasProject;
  selectedItemIds: string[];
  addCanvas: () => void;
  /** Copies the canvas (new item ids, numbered "COPY" name) right after it and makes the copy active. */
  duplicateCanvas: (id: string) => void;
  /** `checked`: the canvas is ticked for batch export, so that an undo ticks it again. */
  removeCanvas: (id: string, checked: boolean) => void;
  renameCanvas: (id: string, name: string) => void;
  selectCanvas: (id: string) => void;
  /** Adds a screen to the active canvas (docked to the right unless a position is given). */
  addItem: (patternId: string, position?: { x: number; y: number }) => void;
  /** Adds several screens at the given positions (a dropped group); screens already placed are skipped. */
  addItems: (entries: { patternId: string; x: number; y: number }[]) => void;
  moveItem: (itemId: string, x: number, y: number) => void;
  /** Moves several screens by the same delta. */
  moveItems: (itemIds: string[], dx: number, dy: number) => void;
  removeItem: (itemId: string) => void;
  removeItems: (itemIds: string[]) => void;
  /** Selects a single screen (or clears the selection with null). */
  selectItem: (itemId: string | null) => void;
  setSelection: (itemIds: string[]) => void;
  toggleSelection: (itemId: string) => void;
  selectAll: () => void;
}

export const CanvasesContext = createContext<CanvasesContextValue | null>(null);
