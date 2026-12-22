import { useLayoutEffect, useRef } from 'react';
import { downloadProjectorPng, downloadProjectorsPng, type ProjectorTarget } from '../../lib/exportProjection';
import { getSelectedProjector } from '../../lib/projectorKeys';
import { projectorExports } from '../../store/projectorExportStore';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import ExportFooter from '../ExportFooter';
import SectionedSidebar from '../SectionedSidebar';
import BlendSection from './BlendSection';
import LensSection from './LensSection';
import ProjectorList from './ProjectorList';

interface ProjectorSidebarProps {
  onEditSurface: (surfaceId: string) => void;
}

/** Projectors sidebar: list, Blend, Lens and distance over the export footer. */
export default function ProjectorSidebar({ onEditSurface }: ProjectorSidebarProps) {
  const { activeSurface } = useSurfaces();
  const { chosen, getSidebarScroll, setSidebarScroll } = useProjectorsUi();
  // The export state outlives this component, so a running export survives a view switch
  const { job, progress, error } = projectorExports.useState();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = getSidebarScroll();
  }, [getSidebarScroll]);

  const exportOne = (target: ProjectorTarget) =>
    void projectorExports.run('single', async (setProgress) => {
      setProgress('Rendering...');
      await downloadProjectorPng(target);
    });

  const exportMany = (targets: ProjectorTarget[]) =>
    void projectorExports.run('batch', (setProgress) => {
      // Shown before the first projector is rendered
      setProgress(`Saving 1 / ${targets.length}...`);
      return downloadProjectorsPng(targets, (done, total) => {
        if (done < total) setProgress(`Saving ${done + 1} / ${total}...`);
      });
    });

  // Re-mounted per surface, so input drafts do not follow to another one
  const key = activeSurface.id;

  return (
    <SectionedSidebar
      scrollRef={scrollRef}
      onScroll={(e) => setSidebarScroll(e.currentTarget.scrollTop)}
      sections={[
        {
          key: 'list',
          node: (
            <ProjectorList
              exporting={job !== null}
              onExportMany={exportMany}
              onExportOne={exportOne}
              onEditSurface={onEditSurface}
            />
          ),
        },
        { key: 'blend', node: <BlendSection key={key} /> },
        { key: 'lens', node: <LensSection key={key} /> },
      ]}
      footer={
        <ExportFooter
          onExport={() => exportOne({ surface: activeSurface, index: getSelectedProjector(activeSurface, chosen) })}
          loading={job !== null}
          disabled={activeSurface.mode !== 'projectors'}
          progress={progress}
          error={error}
          onDismissError={projectorExports.dismissError}
        />
      }
    />
  );
}
