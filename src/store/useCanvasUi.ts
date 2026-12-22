import { useContext } from 'react';
import { CanvasUiContext, type CanvasUiContextValue } from './CanvasUiContext';

export function useCanvasUi(): CanvasUiContextValue {
  const ctx = useContext(CanvasUiContext);
  if (!ctx) throw new Error('useCanvasUi must be used inside <CanvasUiProvider>');
  return ctx;
}
