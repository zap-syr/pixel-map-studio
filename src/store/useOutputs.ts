import { useContext } from 'react';
import { OutputsContext, type OutputsContextValue } from './OutputsContext';

export function useOutputs(): OutputsContextValue {
  const ctx = useContext(OutputsContext);
  if (!ctx) throw new Error('useOutputs must be used inside <ProjectProvider>');
  return ctx;
}
