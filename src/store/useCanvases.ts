import { useContext } from 'react';
import { CanvasesContext, type CanvasesContextValue } from './CanvasesContext';

export function useCanvases(): CanvasesContextValue {
  const ctx = useContext(CanvasesContext);
  if (!ctx) throw new Error('useCanvases must be used inside <ProjectProvider>');
  return ctx;
}
