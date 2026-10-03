import { createContext } from 'react';
import type { PatternConfig } from '../types/pattern';

export interface PatternsContextValue {
  patterns: PatternConfig[];
  activePattern: PatternConfig;
  addPattern: () => void;
  duplicatePattern: (id: string) => void;
  removePattern: (id: string) => void;
  updatePattern: (id: string, patch: Partial<Omit<PatternConfig, 'id'>>) => void;
  selectPattern: (id: string) => void;
  /** Removes or restores one panel (1-based row/col); `removed` forces the state instead of toggling. */
  togglePanel: (id: string, row: number, col: number, removed?: boolean) => void;
}

export const PatternsContext = createContext<PatternsContextValue | null>(null);
