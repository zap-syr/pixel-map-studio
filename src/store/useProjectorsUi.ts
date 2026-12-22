import { useContext } from 'react';
import { ProjectorsUiContext, type ProjectorsUiContextValue } from './ProjectorsUiContext';

export function useProjectorsUi(): ProjectorsUiContextValue {
  const ctx = useContext(ProjectorsUiContext);
  if (!ctx) throw new Error('useProjectorsUi must be used inside <ProjectorsUiProvider>');
  return ctx;
}
