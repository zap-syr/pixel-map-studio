import { createContext, type Dispatch } from 'react';
import type { PagesAction, PagesState } from './pagesReducer';
import type { PageRemoveAction } from './projectReducer';

export interface PagesContextValue extends PagesState {
  /** The pictures of the autosave are still being read: those without data are not missing yet. */
  picturesLoading: boolean;
  dispatch: Dispatch<PagesAction | PageRemoveAction>;
}

export const PagesContext = createContext<PagesContextValue | null>(null);
