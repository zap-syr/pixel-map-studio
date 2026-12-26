import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEditTarget } from '../../hooks/useEditTarget';
import { useElementSize } from '../../hooks/useElementSize';
import { useViewportCommands } from '../../hooks/useViewportCommands';
import { useWheelGestures } from '../../hooks/useWheelGestures';
import { getCaptions } from '../../lib/cabling/captions';
import { hasPanelLabels } from '../../lib/cabling/draw';
import {
  SHORT_CAPTIONS, STAGE_ROOM, fitStage, getStageLayout, getUnitGroups, isShortStage,
} from '../../lib/cabling/layout';
import { setPicked, type StageSide } from '../../lib/cabling/ui';
import {
  getDataChip, getEmptyStage, getPortsMetric, getPowerChip, getPowerMetrics,
} from '../../lib/cabling/view';
import { getScreenMetrics } from '../../lib/screenLabels';
import {
  BUTTON_ZOOM_STEP, applyViewGesture, setViewScaleAround, zoomViewAround, type ViewTransform,
} from '../../lib/viewZoom';
import { useUnits } from '../../store/appSettingsStore';
import { useCablingUi } from '../../store/useCablingUi';
import type { CablingMode, CablingSetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import SegmentedControl from '../ui/SegmentedControl';
import { CABLING_SHORTCUTS } from '../viewport/shortcutRows';
import ViewportStatusBar from '../viewport/ViewportStatusBar';
import ZoomToolbar from '../viewport/ZoomToolbar';
import CablingStage from './CablingStage';
import { getScreenView } from './getScreenView';
import StageCaptions, { EmptyMessage } from './StageCaptions';
import { useCablingViewProps } from './useCablingViewProps';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
/** Between the screen and the message of an empty stage below it. */
const EMPTY_GAP = 16;
/** The title ends above this. */
const BELOW_TITLE = 56;

const MODES = [
  { value: 'data' as const, label: 'Data' },
  { value: 'power' as const, label: 'Power' },
];
const SIDES = [
  { value: 'front' as const, label: 'Front' },
  { value: 'rear' as const, label: 'Rear' },
];

interface NoteAt {
  cabling: CablingSetup;
  patterns: readonly PatternConfig[];
  id: string;
}

/** The stage of the Cabling view with its controls and the status bar. */
export default function CablingViewport() {
  const props = useCablingViewProps();
  const unitSystem = useUnits();
  const { patterns, cabling, dispatch, ui, onUiChange } = props;
  const view = getScreenView(props);
  const { screen, chains, picked } = view;
  const isData = ui.mode === 'data';
  const rear = ui.side === 'rear';
  const layout = getStageLayout(screen, rear);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  // `at`: the project the note speaks of, null until the render that has it
  const [status, setStatus] = useState<{ drawing: boolean; note: string | null; at?: NoteAt | null }>({
    drawing: false,
    note: null,
  });
  // The hint after a drawing goes with the next change of any kind, an undo included
  const { at } = status;
  if (status.note && (at?.cabling !== cabling || at.patterns !== patterns || at.id !== screen.id)) {
    setStatus(at === null ? { ...status, at: { cabling, patterns, id: screen.id } } : { drawing: false, note: null });
  }

  // Fitted until the user moves it; the zoom then stays with the screen and its grid, also over a view switch
  const { getView, setView: keepView } = useCablingUi();
  const fitKey = `${screen.id}|${layout.width}x${layout.height}`;
  const [zoom, setZoom] = useState(() => ({ key: fitKey, view: getView(fitKey) }));
  if (zoom.key !== fitKey) setZoom({ key: fitKey, view: getView(fitKey) });
  useEffect(() => keepView(zoom.key, zoom.view), [zoom, keepView]);
  // The block of captions of a high stage keeps one height per screen and width of the stage, whatever it says
  const [captionsRef, captionsSize] = useElementSize<HTMLDivElement>();
  const { units } = cabling.controller;
  const fitTo = (max: number) =>
    fitStage(layout, size, { captions: captionsSize.height, units }, { min: MIN_ZOOM, max });
  const fitted = size.width > 0 ? fitTo(1) : { x: 0, y: 0, scale: 1 };
  const transform = zoom.view ?? fitted;
  const fittedRef = useRef(fitted);
  useLayoutEffect(() => {
    fittedRef.current = fitted;
  });
  const setView = useCallback(
    (update: (v: ViewTransform) => ViewTransform) =>
      setZoom((z) => ({ ...z, view: update(z.view ?? fittedRef.current) })),
    [],
  );

  const center = { x: size.width / 2, y: size.height / 2 };
  const zoomBy = (factor: number) => setView((v) => zoomViewAround(v, factor, center, MIN_ZOOM, MAX_ZOOM));
  const zoomTo = (scale: number) => setView((v) => setViewScaleAround(v, scale, center, MIN_ZOOM, MAX_ZOOM));
  const fit = () => setView(() => fitTo(MAX_ZOOM));
  const canZoomIn = transform.scale < MAX_ZOOM;
  const canZoomOut = transform.scale > MIN_ZOOM;
  useWheelGestures(containerRef, (gesture, pointer) => {
    // A chain is being drawn: the screen must not slide away under the pointer
    if (pointer.buttons & 1) return;
    const box = containerRef.current?.getBoundingClientRect();
    if (!box) return;
    const anchor = { x: pointer.clientX - box.left, y: pointer.clientY - box.top };
    setView((v) => applyViewGesture(v, gesture, anchor, MIN_ZOOM, MAX_ZOOM));
  });
  useViewportCommands({
    zoomIn: () => zoomBy(BUTTON_ZOOM_STEP),
    zoomOut: () => zoomBy(1 / BUTTON_ZOOM_STEP),
    fit,
    actualSize: () => zoomTo(1),
    zoomable: true,
    canZoomIn,
    canZoomOut,
  });

  useEditTarget(() => ({
    chain: picked !== null && isData,
    circuit: picked !== null && !isData,
    delete:
      picked === null
        ? null
        : () => {
            dispatch({ type: 'cabling/deleteChain', mode: ui.mode, id: screen.id, index: picked });
            onUiChange((current) => setPicked(current, screen.id, null));
          },
    selectAll: () => onUiChange((current) => ({ ...current, checked: patterns.map((p) => p.id) })),
  }));

  const empty = getEmptyStage(ui.mode, view.data.result, view.powerResult, chains.length);
  // The message of an empty stage: under the screen, and where there is no room for it, over the screen, above the
  // captions
  const short = isShortStage(size);
  const captionsHeight = short ? SHORT_CAPTIONS : captionsSize.height;
  const emptyTop = transform.y + layout.height * transform.scale + EMPTY_GAP;
  // While a chain is drawn its old figures would be stale, so only what the drawing says is shown
  const chip =
    picked === null || status.drawing
      ? ''
      : isData
        ? getDataChip(view.dataResult, picked, view.data.result.units.length)
        : getPowerChip(view.powerResult, picked, cabling.supply);
  // The status bar of a narrow window has no room for these, so they stand with the figures of the chain
  const message = status.drawing ? 'Release to keep. Drag back to take panels off.' : status.note;
  const [hidden, setHidden] = useState({ labels: false, lengths: false });
  const captions = getCaptions({
    power: !isData,
    backup: chains.some((c) => c.endLabel),
    chains: chains.length > 0,
    hiddenLabels: hidden.labels,
    gaps: view.findings.some((f) => f.kind === 'gap-jumpers'),
    hiddenLengths: hidden.lengths,
    edgeNumbers: !hasPanelLabels(layout, transform.scale),
    unitLines: getUnitGroups(layout, chains) !== null,
    rear,
  });
  const screenMetrics = getScreenMetrics(screen, unitSystem);
  const metrics = [
    ...screenMetrics,
    ...(isData
      ? [getPortsMetric(view.data.result, cabling.controller.backup)].filter((m): m is string => m !== null)
      : getPowerMetrics(view.powerResult, unitSystem)),
  ];
  const hint = status.drawing
    ? ''
    : picked !== null
      ? `Drag from the end of ${chains[picked]!.label.split(' ')[0]} to extend it, elsewhere for a new chain.`
      // Without the limit of a port there is nothing to draw against yet
      : isData && !view.data.result.capacity
        ? ''
        : `Drag across panels to draw a ${isData ? 'chain' : 'circuit'}`;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div ref={containerRef} className="relative min-h-0 flex-1 overflow-hidden bg-app">
        <CablingStage
          // A gesture does not outlive the screen or the mode it began on
          key={`${screen.id}|${ui.mode}`}
          screen={screen}
          layout={layout}
          view={transform}
          size={size}
          chains={chains}
          unconnected={view.unconnected}
          picked={picked}
          endMark={!isData}
          onPick={(index) => {
            setStatus((s) => (s.note ? { ...s, note: null } : s));
            onUiChange((current) => setPicked(current, screen.id, index));
          }}
          onDraw={(index, path) => dispatch({ type: 'cabling/drawChain', mode: ui.mode, id: screen.id, index, path })}
          onDelete={(index) => dispatch({ type: 'cabling/deleteChain', mode: ui.mode, id: screen.id, index })}
          onPan={(dx, dy) => setView((v) => ({ ...v, x: v.x + dx, y: v.y + dy }))}
          onStatus={(next) => setStatus({ ...next, at: null })}
          onHidden={setHidden}
        />

        {/* Ends before the title, and lets the pointer through where it shows nothing */}
        <div className="pointer-events-none absolute top-3 right-[calc(50%+7.5rem)] left-3 flex flex-col items-start gap-2">
          <SegmentedControl<CablingMode>
            aria-label="Cabling"
            value={ui.mode}
            options={MODES}
            onChange={(mode) => {
              setStatus({ drawing: false, note: null });
              onUiChange((current) => ({ ...current, mode }));
            }}
            equalWidth
            size="sm"
            className="pointer-events-auto"
          />
          {(chip || message) && (
            <div className="rounded-control bg-panel px-2.5 py-1 text-caption tabular">
              {chip && <p className="text-fg">{chip}</p>}
              {message && <p className="text-fg-muted">{message}</p>}
            </div>
          )}
        </div>
        <SegmentedControl<StageSide>
          aria-label="Side of the screen"
          value={ui.side}
          options={SIDES}
          onChange={(side) => onUiChange((current) => ({ ...current, side }))}
          equalWidth
          size="sm"
          className="absolute! top-3 right-3"
        />
        {/* The backgrounds keep the title readable over a grid that was moved under it */}
        <div className="pointer-events-none absolute inset-x-40 top-3 flex justify-center text-center">
          <div
            className={`flex flex-col items-center rounded-control bg-app/85 px-3 ${
              rear ? 'min-w-56 border-2 border-fg pt-1 pb-1.5' : 'border-2 border-transparent pt-1 pb-1.5'
            }`}
          >
            <p className={`text-body font-semibold text-fg ${rear ? 'uppercase' : ''}`}>
              {rear ? 'Rear view' : 'Front view'}
            </p>
            <p className="text-caption text-fg-muted">{rear ? 'from behind the screen' : 'as seen by the audience'}</p>
          </div>
        </div>

        <StageCaptions
          ref={captionsRef}
          screen={{ gaps: screen.removedPanels.length > 0, units: units > 1 }}
          lines={captions}
          notice={!isData}
          short={short}
        />
        {empty && (
          // A spacer that gives way keeps the message inside the stage, whatever its height
          <div
            className="pointer-events-none absolute inset-x-6 flex flex-col items-center"
            style={{ top: BELOW_TITLE, bottom: STAGE_ROOM.toolbar + captionsHeight }}
          >
            <div className="min-h-0 shrink" style={{ flexBasis: Math.max(0, emptyTop - BELOW_TITLE) }} />
            <div className="shrink-0">
              <EmptyMessage {...empty} />
            </div>
          </div>
        )}

        <ZoomToolbar
          scale={transform.scale}
          onZoomIn={() => zoomBy(BUTTON_ZOOM_STEP)}
          onZoomOut={() => zoomBy(1 / BUTTON_ZOOM_STEP)}
          onFit={fit}
          onActualSize={() => zoomTo(1)}
          onZoomTo={zoomTo}
          canZoomIn={canZoomIn}
          canZoomOut={canZoomOut}
          fitTooltip="Fit the screen"
        />
      </div>
      <ViewportStatusBar
        metrics={metrics}
        // Resolution, size and panel count stay whole beside the warnings
        keptMetrics={screenMetrics.length}
        notices={view.notices}
        noticesFirst
        hint={hint}
        shortcutsTitle="Cabling shortcuts"
        shortcuts={CABLING_SHORTCUTS}
      />
    </div>
  );
}
