import { useMemo } from 'react';
import { useMapAnalysis } from '../../hooks/useMapAnalysis';
import { getExportLabel, getExportTargets } from '../../lib/exportTargets';
import type { ScreenState } from '../../lib/outputMap/checks';
import { MAX_MAP_SLICES, SLICE_LIMIT_MESSAGE, countSlices } from '../../lib/outputMap/formats';
import { findPlacedSlices } from '../../lib/outputMap/geometry';
import { useOutputs } from '../../store/useOutputs';
import { useOutputsUi } from '../../store/useOutputsUi';
import { usePatterns } from '../../store/usePatterns';
import ExportFooter from '../ExportFooter';
import ScreenLibraryList, { type ScreenRowState } from '../ScreenLibraryList';
import Checkbox from '../ui/Checkbox';
import OutputMapListSection from './OutputMapListSection';
import OutputSelectionSection from './OutputSelectionSection';

const NOT_BUILT = 'The PNG export of output maps is not available yet';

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

  const targets = getExportTargets(
    maps,
    (m) => checkedIds.has(m.id),
    (m) => m.id === activeMap?.id,
  );
  const label = targets.length === 0 ? 'Export map' : getExportLabel(targets.map((m) => m.name || 'Untitled'), 'map', 'maps');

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
      {/* The PNG export comes with the next package: the button stands in its place */}
      <ExportFooter label={label} onExport={() => {}} loading={false} disabled disabledReason={NOT_BUILT} error={null} onDismissError={() => {}}>
        <Checkbox checked={transparent} onChange={setTransparent}>
          Transparent background
        </Checkbox>
      </ExportFooter>
    </div>
  );
}
