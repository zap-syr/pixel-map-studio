import { useContext } from 'react';
import { PatternsContext, type PatternsContextValue } from './PatternsContext';

export function usePatterns(): PatternsContextValue {
  const ctx = useContext(PatternsContext);
  if (!ctx) throw new Error('usePatterns must be used inside <PatternsProvider>');
  return ctx;
}
