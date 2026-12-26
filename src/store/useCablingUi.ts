import { useContext } from 'react';
import { CablingUiContext, type CablingUiContextValue } from './CablingUiContext';

export function useCablingUi(): CablingUiContextValue {
  const ctx = useContext(CablingUiContext);
  if (!ctx) throw new Error('useCablingUi must be used inside <CablingUiProvider>');
  return ctx;
}
