import { useCanvasLayout } from '../hooks/useCanvasLayout';
import { downloadCanvasesPng, downloadCanvasPng } from '../lib/exportCanvas';
import { runCanvasExport, useCanvasExportState } from '../store/canvasExportStore';
import { useCanvases } from '../store/useCanvases';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import type { CanvasProject } from '../types/canvas';
import CanvasFooter from './canvas/CanvasFooter';
import CanvasListSection from './canvas/CanvasListSection';
import ScreenLibrary from './canvas/ScreenLibrary';
import SelectionSection from './canvas/SelectionSection';

/**
 * Left panel of the Canvas view: Canvases (list and batch export), Project screens (fills the free height),
 * Selection (position of the selected screens) and the sticky footer with the export of the active canvas.
 */
export default function CanvasSidebar() {
  const { patterns } = usePatterns();
  const { activeCanvas } = useCanvases();
  const { resolution, itemRects } = useCanvasLayout();

  // Checked canvases and the transparency option live above this component, so they survive a view switch
  const { checkedIds, toggleChecked, toggleAllChecked, transparent, setTransparent } = useCanvasUi();
  // The export state outlives this component, so a running export survives a switch to Screens and back
  const { job, progress, error } = useCanvasExportState();

  const exportBatch = (list: CanvasProject[]) =>
    void runCanvasExport('batch', (setProgress) => {
      // Shown before the first canvas is rendered
      setProgress(`Saving 1 / ${list.length}...`);
      return downloadCanvasesPng(list, patterns, { transparent }, (done, total) => {
        if (done < total) setProgress(`Saving ${done + 1} / ${total}...`);
      });
    });

  return (
    // The frame scrolls this column only when the window is too short for the minimum height
    <div className="flex h-full min-h-[34rem] flex-col">
      <CanvasListSection
        checkedIds={checkedIds}
        onToggleChecked={toggleChecked}
        onToggleAllChecked={toggleAllChecked}
        onExport={exportBatch}
        exporting={job !== null}
        progress={progress}
      />
      <ScreenLibrary />
      <SelectionSection />
      <CanvasFooter
        resolution={resolution}
        screenCount={itemRects.length}
        transparent={transparent}
        onTransparentChange={setTransparent}
        onExport={() => void runCanvasExport('single', () => downloadCanvasPng(activeCanvas, patterns, { transparent }))}
        busy={job !== null}
        rendering={job === 'single'}
        error={error}
      />
    </div>
  );
}
