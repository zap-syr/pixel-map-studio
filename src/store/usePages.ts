import { useContext } from 'react';
import { PagesContext, type PagesContextValue } from './PagesContext';

export function usePages(): PagesContextValue {
  const ctx = useContext(PagesContext);
  if (!ctx) throw new Error('usePages must be used inside <ProjectProvider>');
  return ctx;
}
