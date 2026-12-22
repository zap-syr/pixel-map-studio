import { useContext } from 'react';
import { SurfacesContext, type SurfacesContextValue } from './SurfacesContext';

export function useSurfaces(): SurfacesContextValue {
  const ctx = useContext(SurfacesContext);
  if (!ctx) throw new Error('useSurfaces must be used inside <ProjectProvider>');
  return ctx;
}
