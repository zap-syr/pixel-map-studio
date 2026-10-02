import { createContext } from 'react';
import type { CanvasProject } from '../types/canvas';

export interface CanvasesContextValue {
  canvases: CanvasProject[];
  activeCanvas: CanvasProject;
  selectedItemId: string | null;
  addCanvas: () => void;
  removeCanvas: (id: string) => void;
  renameCanvas: (id: string, name: string) => void;
  selectCanvas: (id: string) => void;
  /** Adds a screen to the active canvas (docked to the right unless a position is given). */
  addItem: (patternId: string, position?: { x: number; y: number }) => void;
  moveItem: (itemId: string, x: number, y: number) => void;
  removeItem: (itemId: string) => void;
  selectItem: (itemId: string | null) => void;
  /** Writes the computed TL:x,y offsets of the active canvas into the patterns. */
  applyOffsets: () => void;
}

export const CanvasesContext = createContext<CanvasesContextValue | null>(null);
