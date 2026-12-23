import { downloadCanvasesPng, downloadCanvasPng, getCanvasExportSize } from '../lib/exportCanvas';
import { RENDERING, reportSaving, savingText } from '../lib/exportProgress';
import { getExportLabel, getExportTargets } from '../lib/exportTargets';
import { dismissCanvasExportError, runCanvasExport, useCanvasExportState } from '../store/canvasExportStore';
import { useCanvases } from '../store/useCanvases';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import CanvasListSection from './canvas/CanvasListSection';
import ScreenLibrary from './canvas/ScreenLibrary';
import SelectionSection from './canvas/SelectionSection';
import ExportFooter from './ExportFooter';
import Checkbox from './ui/Checkbox';

/**
 * Left panel of the Canvas view: Canvases and Project screens (fills the free height) in the scrolling part;
 * below it, always in view, Selection (position of the selected screens) and the export footer.
 */
export default function CanvasSidebar() {
  const { patterns } = usePatterns();
  const { canvases, activeCanvas } = useCanvases();

  // Checked canvases and the transparency option live above this component, so they survive a view switch
  const { checkedIds, toggleChecked, toggleAllChecked, transparent, setTransparent } = useCanvasUi();
  // The export state outlives this component, so a running export survives a switch to Screens and back
  const { job, progress, error, label: runningLabel } = useCanvasExportState();

  const targets = getExportTargets(
    canvases,
    (c) => checkedIds.has(c.id),
    (c) => c.id === activeCanvas.id,
  );
  const label = getExportLabel(
    targets.map((c) => c.name),
    'canvas',
    'canvases',
  );
  // Nothing to save when every target is empty; empty ones among others are named in the error after the batch
  const hasScreens = targets.some((c) => getCanvasExportSize(c, patterns) !== null);

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    if (targets.length === 1) {
      void runCanvasExport(
        'single',
        async (setProgress) => {
          setProgress(RENDERING);
          await downloadCanvasPng(first, patterns, { transparent });
        },
        label,
      );
      return;
    }
    void runCanvasExport(
      'batch',
      (setProgress) => {
        // Shown before the first canvas is rendered
        setProgress(savingText(1, targets.length));
        return downloadCanvasesPng(targets, patterns, { transparent }, reportSaving(setProgress));
      },
      label,
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Scrolls only in short windows, when the library is at its minimum height */}
      <div className="scroll-stable min-h-0 flex-1">
        <div className="flex h-full flex-col">
          <CanvasListSection checkedIds={checkedIds} onToggleChecked={toggleChecked} onToggleAllChecked={toggleAllChecked} />
          <ScreenLibrary />
        </div>
      </div>
      {/* Pinned with the footer: the Position fields are always in view */}
      <SelectionSection />
      <ExportFooter
        label={runningLabel ?? label}
        onExport={exportTargets}
        loading={job !== null}
        disabled={!hasScreens}
        progress={progress}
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
