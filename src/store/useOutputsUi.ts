import { useContext } from 'react';
import { OutputsUiContext, type OutputsUiContextValue } from './OutputsUiContext';

export function useOutputsUi(): OutputsUiContextValue {
  const ctx = useContext(OutputsUiContext);
  if (!ctx) throw new Error('useOutputsUi must be used inside <OutputsUiProvider>');
  return ctx;
}
