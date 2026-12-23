import { useState } from 'react';
import { downloadPatternPng, downloadPatternsPng } from '../lib/exportPng';
import { RENDERING, reportSaving } from '../lib/exportProgress';
import { getExportLabel, getExportTargets } from '../lib/exportTargets';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { usePatterns } from '../store/usePatterns';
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
  const [exportError, setExportError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [runningLabel, setRunningLabel] = useState<string | null>(null);

  const exporting = progress !== null;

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

  const runExport = async (job: () => Promise<void>) => {
    setExportError(null);
    setProgress(RENDERING);
    setRunningLabel(label);
    try {
      await job();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setProgress(null);
      setRunningLabel(null);
    }
  };

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    void runExport(() =>
      targets.length === 1 ? downloadPatternPng(first) : downloadPatternsPng(targets, reportSaving(setProgress, 'Done')),
    );
  };

  return (
    <SectionedSidebar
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
          loading={exporting}
          progress={progress}
          error={exportError}
          onDismissError={() => setExportError(null)}
        />
      }
    />
  );
}
