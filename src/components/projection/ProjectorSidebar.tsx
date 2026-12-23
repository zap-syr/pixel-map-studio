import { useLayoutEffect, useRef } from 'react';
import { downloadProjectorPng, downloadProjectorsPng, type ProjectorTarget } from '../../lib/exportProjection';
import { RENDERING, reportSaving, savingText } from '../../lib/exportProgress';
import { getExportLabel } from '../../lib/exportTargets';
import { getProjectorName } from '../../lib/projection';
import { getActiveProjectorKey } from '../../lib/projectorKeys';
import { getProjectorBatch } from '../../lib/projectorList';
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
  const { surfaces, activeSurface } = useSurfaces();
  const { chosen, checked, getSidebarScroll, setSidebarScroll } = useProjectorsUi();
  // The export state outlives this component, so a running export survives a view switch
  const { job, progress, error, label: runningLabel } = projectorExports.useState();
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = getSidebarScroll();
  }, [getSidebarScroll]);

  const labelOf = (list: readonly ProjectorTarget[]) =>
    getExportLabel(
      list.map((t) => getProjectorName(t.surface, t.index)),
      'projector',
    );

  const exportOne = (target: ProjectorTarget) =>
    void projectorExports.run(
      'single',
      async (setProgress) => {
        setProgress(RENDERING);
        await downloadProjectorPng(target);
      },
      labelOf([target]),
    );

  const exportMany = (list: ProjectorTarget[]) =>
    void projectorExports.run(
      'batch',
      (setProgress) => {
        // Shown before the first projector is rendered
        setProgress(savingText(1, list.length));
        return downloadProjectorsPng(list, reportSaving(setProgress));
      },
      labelOf(list),
    );

  const targets = getProjectorBatch(surfaces, checked, getActiveProjectorKey(activeSurface, chosen));

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    if (targets.length === 1) exportOne(first);
    else exportMany(targets);
  };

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
          label={runningLabel ?? labelOf(targets)}
          onExport={exportTargets}
          loading={job !== null}
          disabled={targets.length === 0}
          progress={progress}
          error={error}
          onDismissError={projectorExports.dismissError}
        />
      }
    />
  );
}
