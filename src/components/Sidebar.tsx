import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { downloadPatternPng, downloadPatternsPng } from '../lib/exportPng';
import { usePatterns } from '../store/usePatterns';
import type { PatternConfig } from '../types/pattern';
import PatternElements from './PatternElements';
import PatternForm from './PatternForm';
import PatternList from './PatternList';
import SummaryInfo from './SummaryInfo';
import Button from './ui/Button';
import IconButton from './ui/IconButton';

/** Full-bleed divider (up to the scrollbar gutter) centered in the gap between two sections. */
function SectionDivider() {
  return <div aria-hidden className="-mr-[calc(var(--space-pad)-var(--scrollbar-w))] -ml-pad h-px shrink-0 bg-line" />;
}

/**
 * Screens sidebar: the scrolling sections (list, settings, pattern elements) and a footer that stays in view
 * with the summary and the primary export. Export progress and errors float above the footer, so they never
 * change the layout.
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

      <footer className="relative flex shrink-0 flex-col gap-2 border-t border-line bg-panel p-pad">
        {(progress || exportError) && (
          <div
            role={exportError ? 'alert' : 'status'}
            className={`absolute inset-x-pad bottom-full mb-2 flex items-start gap-2 rounded-control border py-1.5 pr-1 pl-3 text-caption shadow-popover ${
              exportError ? 'border-danger/40 bg-(--danger-bg) text-danger' : 'border-popover bg-raised text-fg-muted'
            }`}
          >
            <span className="min-w-0 flex-1 whitespace-pre-line">{exportError ?? progress}</span>
            {exportError && (
              <IconButton label="Dismiss" icon={<X size={16} aria-hidden />} onClick={() => setExportError(null)} />
            )}
          </div>
        )}
        <SummaryInfo pattern={activePattern} />
        <Button
          variant="primary"
          size="lg"
          icon={<Download size={16} aria-hidden />}
          loading={exporting}
          onClick={() => void runExport(() => downloadPatternPng(activePattern))}
          className="w-full"
        >
          Export PNG
        </Button>
      </footer>
    </div>
  );
}
