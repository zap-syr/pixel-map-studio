import { useContext } from 'react';
import { SurfacesUiContext, type SurfacesUiContextValue } from './SurfacesUiContext';

export function useSurfacesUi(): SurfacesUiContextValue {
  const ctx = useContext(SurfacesUiContext);
  if (!ctx) throw new Error('useSurfacesUi must be used inside <SurfacesUiProvider>');
  return ctx;
}
