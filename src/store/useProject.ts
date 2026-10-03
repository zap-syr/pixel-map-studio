import { useContext } from 'react';
import { ProjectContext, type ProjectContextValue } from './ProjectContext';

export function useProject(): ProjectContextValue {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside <ProjectProvider>');
  return ctx;
}
