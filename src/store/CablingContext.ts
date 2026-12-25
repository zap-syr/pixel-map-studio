import { createContext } from 'react';
import type { CablingSetup } from '../types/cabling';
import type { CablingAction } from './cablingReducer';

export interface CablingContextValue {
  cabling: CablingSetup;
  dispatch: (action: CablingAction) => void;
}

export const CablingContext = createContext<CablingContextValue | null>(null);
