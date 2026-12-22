import { useSelectProjector } from '../../hooks/useSelectProjector';
import type { ProjectionView } from '../../types/app';
import ProjectorSidebar from './ProjectorSidebar';
import SurfaceSidebar from './SurfaceSidebar';

interface ProjectionSidebarProps {
  view: ProjectionView;
  onViewChange: (view: ProjectionView) => void;
}

/** The sidebar of the current view of the Projection domain. */
export default function ProjectionSidebar({ view, onViewChange }: ProjectionSidebarProps) {
  const select = useSelectProjector();
  if (view === 'surfaces') return <SurfaceSidebar />;
  return (
    <ProjectorSidebar
      onEditSurface={(surfaceId) => {
        select(surfaceId);
        onViewChange('surfaces');
        // The menu and its row go away with the view: the surface's new row takes the focus
        requestAnimationFrame(() => {
          document.querySelector<HTMLElement>(`[aria-label="Surfaces list"] [data-surface-id="${surfaceId}"] [data-row-main]`)?.focus();
        });
      }}
    />
  );
}
