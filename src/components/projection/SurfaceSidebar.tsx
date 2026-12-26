import { downloadSurfacePng, downloadSurfacesPng } from '../../lib/exportProjection';
import { RENDERING, reportSaving, savingText } from '../../lib/exportProgress';
import { getExportLabel, getExportTargets } from '../../lib/exportTargets';
import { useSidebarScroll } from '../../hooks/useSidebarScroll';
import { useSurfaceSelection } from '../../hooks/useSurfaceSelection';
import { useUnits } from '../../store/appSettingsStore';
import { surfaceExports } from '../../store/surfaceExportStore';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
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
  const { surfaces, activeSurface } = useSurfaces();
  const { selectedIds } = useSurfaceSelection();
  const { getSidebarScroll, setSidebarScroll } = useSurfacesUi();
  // The export state outlives this component, so a running export survives a switch to LED Wall and back
  const { job, progress, error, label: runningLabel } = surfaceExports.useState();
  const { scrollRef, onScroll } = useSidebarScroll(getSidebarScroll, setSidebarScroll);
  const units = useUnits();

  // The selection always holds the active surface, so it is what counts as checked
  const targets = getExportTargets(
    surfaces,
    (s) => selectedIds.includes(s.id),
    (s) => s.id === activeSurface.id,
  );
  const exportLabel = getExportLabel(
    targets.map((s) => s.name),
    'surface',
  );

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    if (targets.length === 1) {
      void surfaceExports.run(
        'single',
        async (setProgress) => {
          setProgress(RENDERING);
          await downloadSurfacePng(first, units);
        },
        exportLabel,
      );
      return;
    }
    void surfaceExports.run(
      'batch',
      (setProgress) => {
        // Shown before the first surface is rendered
        setProgress(savingText(1, targets.length));
        return downloadSurfacesPng(targets, units, reportSaving(setProgress));
      },
      exportLabel,
    );
  };

  // Re-mounted per surface, so input drafts and an upload error do not follow to another one
  const key = activeSurface.id;

  return (
    <SectionedSidebar
      scrollRef={scrollRef}
      onScroll={onScroll}
      sections={[
        { key: 'list', node: <SurfaceList /> },
        { key: 'settings', node: <SurfaceForm key={key} /> },
        { key: 'grid', node: <SurfaceGridSection key={key} /> },
        { key: 'elements', node: <SurfaceElements key={key} /> },
      ]}
      footer={
        <ExportFooter
          label={runningLabel ?? exportLabel}
          onExport={exportTargets}
          loading={job !== null}
          progress={progress}
          error={error}
          onDismissError={surfaceExports.dismissError}
        />
      }
    />
  );
}
