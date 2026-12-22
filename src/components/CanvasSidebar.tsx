import { useState } from 'react';
import { useCanvasLayout } from '../hooks/useCanvasLayout';
import { downloadCanvasesPng, downloadCanvasPng } from '../lib/exportCanvas';
import { useCanvases } from '../store/useCanvases';
import { usePatterns } from '../store/usePatterns';
import type { CanvasProject } from '../types/canvas';
import CanvasFooter from './canvas/CanvasFooter';
import CanvasListSection from './canvas/CanvasListSection';
import ScreenLibrary from './canvas/ScreenLibrary';
import SelectionSection from './canvas/SelectionSection';

type ExportJob = 'single' | 'batch';

/**
 * Left panel of the Canvas view: Canvases (list and batch export), Project screens (fills the free height),
 * Selection (position of the selected screens) and the sticky footer with the export of the active canvas.
 */
export default function CanvasSidebar() {
  const { patterns } = usePatterns();
  const { canvases, activeCanvas } = useCanvases();
  const { resolution, itemRects } = useCanvasLayout();

  const [checkedIds, setCheckedIds] = useState<ReadonlySet<string>>(new Set());
  const [transparent, setTransparent] = useState(false);
  const [job, setJob] = useState<ExportJob | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const toggleChecked = (id: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAllChecked = () =>
    setCheckedIds((prev) =>
      canvases.every((c) => prev.has(c.id)) ? new Set() : new Set(canvases.map((c) => c.id)),
    );

  const runExport = async (kind: ExportJob, work: () => Promise<void>) => {
    setExportError(null);
    setProgress(null);
    setJob(kind);
    try {
      await work();
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setJob(null);
      setProgress(null);
    }
  };

  const exportBatch = (list: CanvasProject[]) =>
    runExport('batch', () =>
      downloadCanvasesPng(list, patterns, { transparent }, (done, total) =>
        setProgress(done < total ? `Saving ${done + 1} / ${total}...` : 'Done'),
      ),
    );

  const status = exportError
    ? { kind: 'error' as const, text: exportError }
    : job === 'batch' && progress
      ? { kind: 'progress' as const, text: progress }
      : null;

  return (
    // The frame scrolls this column only when the window is too short for the minimum height
    <div className="flex h-full min-h-[34rem] flex-col">
      <CanvasListSection
        checkedIds={checkedIds}
        onToggleChecked={toggleChecked}
        onToggleAllChecked={toggleAllChecked}
        onExport={exportBatch}
        exporting={job !== null}
        progress={job === 'batch' ? progress : null}
      />
      <ScreenLibrary />
      <SelectionSection />
      <CanvasFooter
        resolution={resolution}
        screenCount={itemRects.length}
        transparent={transparent}
        onTransparentChange={setTransparent}
        onExport={() => runExport('single', () => downloadCanvasPng(activeCanvas, patterns, { transparent }))}
        busy={job !== null}
        rendering={job === 'single'}
        status={status}
      />
    </div>
  );
}
