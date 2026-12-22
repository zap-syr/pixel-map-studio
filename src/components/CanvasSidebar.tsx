import { useCanvasLayout } from '../hooks/useCanvasLayout';
import { downloadCanvasesPng, downloadCanvasPng } from '../lib/exportCanvas';
import { dismissCanvasExportError, runCanvasExport, useCanvasExportState } from '../store/canvasExportStore';
import { useCanvases } from '../store/useCanvases';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import type { CanvasProject } from '../types/canvas';
import CanvasListSection from './canvas/CanvasListSection';
import ScreenLibrary from './canvas/ScreenLibrary';
import SelectionSection from './canvas/SelectionSection';
import ExportFooter from './ExportFooter';
import Checkbox from './ui/Checkbox';

/**
 * Left panel of the Canvas view: Canvases (list and batch export) and Project screens (fills the free height)
 * in the scrolling part; below it, always in view, Selection (position of the selected screens) and the footer
 * with the export of the active canvas.
 */
export default function CanvasSidebar() {
  const { patterns } = usePatterns();
  const { activeCanvas } = useCanvases();
  const { itemRects } = useCanvasLayout();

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
    <div className="flex h-full min-h-0 flex-col">
      {/* Scrolls only in short windows, when the library is at its minimum height */}
      <div className="scroll-stable min-h-0 flex-1">
        <div className="flex h-full flex-col">
          <CanvasListSection
            checkedIds={checkedIds}
            onToggleChecked={toggleChecked}
            onToggleAllChecked={toggleAllChecked}
            onExport={exportBatch}
            exporting={job !== null}
            progress={progress}
          />
          <ScreenLibrary />
        </div>
      </div>
      {/* Pinned with the footer: the Position fields are always in view */}
      <SelectionSection />
      <ExportFooter
        onExport={() => void runCanvasExport('single', () => downloadCanvasPng(activeCanvas, patterns, { transparent }))}
        loading={job === 'single'}
        disabled={job !== null || itemRects.length === 0}
        error={error}
        onDismissError={dismissCanvasExportError}
      >
        <Checkbox checked={transparent} onChange={setTransparent}>
          Transparent background
        </Checkbox>
      </ExportFooter>
    </div>
  );
}
