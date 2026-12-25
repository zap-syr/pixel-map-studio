import { useMemo } from 'react';
import { useMapAnalysis } from '../../hooks/useMapAnalysis';
import { downloadOutputPng, downloadOutputsPng, getOutputExportPlan } from '../../lib/exportOutputs';
import { RENDERING, reportSaving, savingText } from '../../lib/exportProgress';
import type { ScreenState } from '../../lib/outputMap/checks';
import { MAX_MAP_SLICES, SLICE_LIMIT_MESSAGE, countSlices } from '../../lib/outputMap/formats';
import { findPlacedSlices } from '../../lib/outputMap/geometry';
import { outputExports } from '../../store/outputExportStore';
import { useOutputs } from '../../store/useOutputs';
import { useOutputsUi } from '../../store/useOutputsUi';
import { usePatterns } from '../../store/usePatterns';
import ExportFooter from '../ExportFooter';
import ScreenLibraryList, { type ScreenRowState } from '../ScreenLibraryList';
import Checkbox from '../ui/Checkbox';
import OutputMapListSection from './OutputMapListSection';
import OutputSelectionSection from './OutputSelectionSection';

function getRowState(state: ScreenState | undefined, hasOutputs: boolean, selected: boolean): ScreenRowState {
  const row = { draggable: false, addable: false, removable: false, selected };
  switch (state) {
    case 'placed':
      return { ...row, removable: true, status: { text: 'Placed' } };
    case 'partly':
      // What is left of it can still be dragged in
      return { ...row, draggable: hasOutputs, removable: true, status: { text: 'Partly', warning: true } };
    case 'check':
      return { ...row, removable: true, status: { text: 'Check', warning: true } };
    default:
      return { ...row, draggable: hasOutputs, addable: hasOutputs };
  }
}

/**
 * Left panel of the Outputs view, with the skeleton of the Canvas view: output maps and project screens in the
 * scrolling part; below it, always in view, Selection and the export footer.
 */
export default function OutputsSidebar() {
  const { patterns } = usePatterns();
  const { maps, activeMap, selectedSliceIds, addScreen, removeScreen } = useOutputs();
  const { checkedIds, transparent, setTransparent, getLibraryScroll, setLibraryScroll } = useOutputsUi();
  const analysis = useMapAnalysis(activeMap);
  const hasOutputs = (activeMap?.outputs.length ?? 0) > 0;
  const slicesFull = activeMap !== null && countSlices(activeMap) >= MAX_MAP_SLICES;

  const placed = useMemo(
    () =>
      new Set(
        [...(analysis?.screens ?? [])].flatMap(([id, state]) => (state === 'placed' || state === 'check' ? [id] : [])),
      ),
    [analysis],
  );
  const selectedScreens = new Set(
    activeMap ? findPlacedSlices(activeMap, patterns, selectedSliceIds).map((s) => s.pattern.id) : [],
  );

  // The export state outlives this component, so a running export survives a view switch
  const { job, progress, error, label: runningLabel } = outputExports.useState();
  const { targets, label, reason } = getOutputExportPlan(maps, checkedIds, activeMap?.id ?? '');

  const exportTargets = () => {
    const [first] = targets;
    if (!first) return;
    if (targets.length === 1) {
      void outputExports.run(
        'single',
        async (setProgress) => {
          setProgress(RENDERING);
          await downloadOutputPng(first, patterns, { transparent });
        },
        label,
      );
      return;
    }
    void outputExports.run(
      'batch',
      (setProgress) => {
        // Shown before the first output is rendered
        setProgress(savingText(1, targets.length));
        return downloadOutputsPng(targets, patterns, { transparent }, reportSaving(setProgress));
      },
      label,
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Scrolls only in short windows, when the library is at its minimum height */}
      <div className="scroll-stable min-h-0 flex-1">
        <div className="flex h-full flex-col">
          <OutputMapListSection />
          <ScreenLibraryList
            placed={placed}
            getRow={({ id }) => getRowState(analysis?.screens.get(id), hasOutputs, selectedScreens.has(id))}
            target="output"
            canAdd={hasOutputs}
            completeText="Placed"
            dragGroupHint="Or drag the group row into an output"
            addBlocked={slicesFull ? SLICE_LIMIT_MESSAGE : undefined}
            onAdd={addScreen}
            onRemove={removeScreen}
            getScroll={getLibraryScroll}
            setScroll={setLibraryScroll}
          />
        </div>
      </div>
      {/* Pinned with the footer: the Position fields are always in view */}
      <OutputSelectionSection />
      <ExportFooter
        label={runningLabel ?? label}
        onExport={exportTargets}
        loading={job !== null}
        disabled={targets.length === 0}
        disabledReason={job === null ? reason : undefined}
        progress={progress}
        error={error}
        onDismissError={outputExports.dismissError}
      >
        <Checkbox checked={transparent} onChange={setTransparent}>
          Transparent background
        </Checkbox>
      </ExportFooter>
    </div>
  );
}
