import { useContext } from 'react';
import { CablingContext, type CablingContextValue } from './CablingContext';

export function useCabling(): CablingContextValue {
  const ctx = useContext(CablingContext);
  if (!ctx) throw new Error('useCabling must be used inside <ProjectProvider>');
  return ctx;
}
