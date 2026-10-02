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
}

export const PatternsContext = createContext<PatternsContextValue | null>(null);
