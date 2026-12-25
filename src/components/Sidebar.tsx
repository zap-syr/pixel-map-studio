import { downloadPatternPng, downloadPatternsPng } from '../lib/exportPng';
import { RENDERING, reportSaving, savingText } from '../lib/exportProgress';
import { getExportLabel, getExportTargets } from '../lib/exportTargets';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { useSidebarScroll } from '../hooks/useSidebarScroll';
import { getPngNaming } from '../store/exportNaming';
import { screenExports } from '../store/screenExportStore';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import { useScreensUi } from '../store/useScreensUi';
import ExportFooter from './ExportFooter';
import PatternElements from './PatternElements';
import PatternForm from './PatternForm';
import PatternList from './PatternList';
import SectionedSidebar from './SectionedSidebar';

/**
 * Screens sidebar: the scrolling sections (list, settings, pattern elements) and the export footer that stays in
 * view. The resolution and size of the screen are in the status bar under the preview.
 */
export default function Sidebar() {
  const { patterns, activePattern } = usePatterns();
  const { selectedIds } = useScreenSelection();
  const { projectName } = useProject();
  const { getSidebarScroll, setSidebarScroll } = useScreensUi();
  const { scrollRef, onScroll } = useSidebarScroll(getSidebarScroll, setSidebarScroll);
  // The export state outlives this component, so a running export survives a view switch
  const { job, progress, error, label: runningLabel } = screenExports.useState();

  // The selection always holds the active screen, so it is what counts as checked
  const targets = getExportTargets(
    patterns,
    (p) => selectedIds.includes(p.id),
    (p) => p.id === activePattern.id,
  );
  const label = getExportLabel(
    targets.map((p) => p.screenName),
    'screen',
  );

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    if (targets.length === 1) {
      void screenExports.run(
        'single',
        async (setProgress) => {
          setProgress(RENDERING);
          await downloadPatternPng(first, getPngNaming(projectName));
        },
        label,
      );
      return;
    }
    void screenExports.run(
      'batch',
      (setProgress) => {
        // Shown before the first screen is rendered
        setProgress(savingText(1, targets.length));
        return downloadPatternsPng(targets, reportSaving(setProgress), getPngNaming(projectName));
      },
      label,
    );
  };

  return (
    <SectionedSidebar
      scrollRef={scrollRef}
      onScroll={onScroll}
      sections={[
        { key: 'list', node: <PatternList /> },
        // Re-mount the form (and its input drafts) when another screen is selected
        { key: 'settings', node: <PatternForm key={activePattern.id} /> },
        { key: 'elements', node: <PatternElements /> },
      ]}
      footer={
        <ExportFooter
          label={runningLabel ?? label}
          onExport={exportTargets}
          loading={job !== null}
          progress={progress}
          error={error}
          onDismissError={screenExports.dismissError}
        />
      }
    />
  );
}
