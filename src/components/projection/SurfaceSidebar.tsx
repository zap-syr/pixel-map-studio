import { useLayoutEffect, useRef } from 'react';
import { downloadSurfacePng, downloadSurfacesPng } from '../../lib/exportProjection';
import { surfaceExports } from '../../store/surfaceExportStore';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import ExportFooter from '../ExportFooter';
import SectionedSidebar from '../SectionedSidebar';
import SurfaceElements from './SurfaceElements';
import SurfaceForm from './SurfaceForm';
import SurfaceGridSection from './SurfaceGridSection';
import SurfaceList from './SurfaceList';

/**
 * Surfaces sidebar: list, Settings, Grid and Pattern elements over the export footer. The resolution and the
 * notices of the surface are in the status bar under the stage.
 */
export default function SurfaceSidebar() {
  const { activeSurface } = useSurfaces();
  const { getSidebarScroll, setSidebarScroll } = useSurfacesUi();
  // The export state outlives this component, so a running export survives a switch to LED Wall and back
  const { job, progress, error } = surfaceExports.useState();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = getSidebarScroll();
  }, [getSidebarScroll]);

  const exportOne = () =>
    void surfaceExports.run('single', async (setProgress) => {
      setProgress('Rendering...');
      await downloadSurfacePng(activeSurface);
    });

  const exportMany = (list: SurfaceConfig[]) =>
    void surfaceExports.run('batch', (setProgress) => {
      // Shown before the first surface is rendered
      setProgress(`Saving 1 / ${list.length}...`);
      return downloadSurfacesPng(list, (done, total) => {
        if (done < total) setProgress(`Saving ${done + 1} / ${total}...`);
      });
    });

  // Re-mounted per surface, so input drafts and an upload error do not follow to another one
  const key = activeSurface.id;

  return (
    <SectionedSidebar
      scrollRef={scrollRef}
      onScroll={(e) => setSidebarScroll(e.currentTarget.scrollTop)}
      sections={[
        { key: 'list', node: <SurfaceList exporting={job !== null} onExport={exportMany} /> },
        { key: 'settings', node: <SurfaceForm key={key} /> },
        { key: 'grid', node: <SurfaceGridSection key={key} /> },
        { key: 'elements', node: <SurfaceElements key={key} /> },
      ]}
      footer={
        <ExportFooter
          onExport={exportOne}
          loading={job !== null}
          progress={progress}
          error={error}
          onDismissError={surfaceExports.dismissError}
        />
      }
    />
  );
}
