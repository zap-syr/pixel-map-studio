import { useState } from 'react';
import { downloadPatternPng, downloadPatternsPng } from '../lib/exportPng';
import { usePatterns } from '../store/usePatterns';
import type { PatternConfig } from '../types/pattern';
import ExportFooter from './ExportFooter';
import PatternElements from './PatternElements';
import PatternForm from './PatternForm';
import PatternList from './PatternList';

/** Full-bleed divider (up to the scrollbar gutter) centered in the gap between two sections. */
function SectionDivider() {
  return <div aria-hidden className="-mr-[calc(var(--space-pad)-var(--scrollbar-w))] -ml-pad h-px shrink-0 bg-line" />;
}

/**
 * Screens sidebar: the scrolling sections (list, settings, pattern elements) and the export footer that stays in
 * view. The resolution and size of the screen are in the status bar under the preview.
 */
export default function Sidebar() {
  const { activePattern } = usePatterns();
  const [exportError, setExportError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const exporting = progress !== null;

  const runExport = async (job: () => Promise<void>) => {
    setExportError(null);
    setProgress('Rendering...');
    try {
      await job();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setProgress(null);
    }
  };

  const downloadMany = (list: PatternConfig[]) =>
    runExport(() =>
      downloadPatternsPng(list, (done, total) =>
        setProgress(done < total ? `Saving ${done + 1} / ${total}...` : 'Done'),
      ),
    );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="scroll-stable min-h-0 flex-1">
        <div className="pr-pad-gutter flex flex-col gap-[calc(var(--space-section)/2)] py-pad pl-pad">
          <PatternList exporting={exporting} onExport={(list) => void downloadMany(list)} />
          <SectionDivider />
          {/* Re-mount the form (and its input drafts) when another screen is selected */}
          <PatternForm key={activePattern.id} />
          <SectionDivider />
          <PatternElements />
        </div>
      </div>

      <ExportFooter
        onExport={() => void runExport(() => downloadPatternPng(activePattern))}
        loading={exporting}
        progress={progress}
        error={exportError}
        onDismissError={() => setExportError(null)}
      />
    </div>
  );
}
