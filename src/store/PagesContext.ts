import { createContext, type Dispatch } from 'react';
import type { PagesAction, PagesState } from './pagesReducer';
import type { PageRemoveAction } from './projectReducer';

export interface PagesContextValue extends PagesState {
  dispatch: Dispatch<PagesAction | PageRemoveAction>;
}

export const PagesContext = createContext<PagesContextValue | null>(null);
