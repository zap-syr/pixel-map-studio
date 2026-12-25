import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { useEditTarget } from '../../hooks/useEditTarget';
import { useElementSize } from '../../hooks/useElementSize';
import { useViewportCommands } from '../../hooks/useViewportCommands';
import { useWheelGestures } from '../../hooks/useWheelGestures';
import { hasPanelLabels } from '../../lib/cabling/draw';
import { getStageLayout, getUnitGroups, type StageLayout } from '../../lib/cabling/layout';
import { PLANNING_NOTICE } from '../../lib/cabling/text';
import { setPicked, type StageSide } from '../../lib/cabling/ui';
import {
  getDataChip, getEmptyStage, getPortsMetric, getPowerChip, getPowerMetrics,
} from '../../lib/cabling/view';
import { getScreenMetrics } from '../../lib/screenLabels';
import {
  BUTTON_ZOOM_STEP, applyViewGesture, clampScale, setViewScaleAround, zoomViewAround, type ViewTransform,
} from '../../lib/viewZoom';
import { useCablingUi } from '../../store/useCablingUi';
import type { CablingMode, ScreenCabling } from '../../types/cabling';
import type { Size } from '../../types/canvas';
import SegmentedControl from '../ui/SegmentedControl';
import { CABLING_SHORTCUTS } from '../viewport/shortcutRows';
import ViewportStatusBar from '../viewport/ViewportStatusBar';
import ZoomToolbar from '../viewport/ZoomToolbar';
import CablingStage from './CablingStage';
import { getScreenView } from './getScreenView';
import { useCablingViewProps } from './useCablingViewProps';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
/**
 * Room around the screen: the sides for labels of the chains, the top for the title, labels and edge numbers, more
 * of either for the headings of units. The bottom is measured.
 */
const PAD = { x: 90, top: 126, units: 26, labels: 50 };
type Margins = { side: number; top: number; bottom: number };
/** Height of the zoom toolbar with its gaps, below the captions. */
const BELOW_CAPTIONS = 56;
/** Between the screen and the message of an empty stage below it. */
const EMPTY_GAP = 16;

const MODES = [
  { value: 'data' as const, label: 'Data' },
  { value: 'power' as const, label: 'Power' },
];
const SIDES = [
  { value: 'front' as const, label: 'Front' },
  { value: 'rear' as const, label: 'Rear' },
];

/** The whole screen in the middle of the free part of the stage. */
function fitView(layout: StageLayout, size: Size, maxScale: number, free: Margins): ViewTransform {
  const width = Math.max(1, size.width - free.side * 2);
  const height = Math.max(1, size.height - free.top - free.bottom);
  const scale = clampScale(Math.min(width / layout.width, height / layout.height), MIN_ZOOM, maxScale);
  return {
    scale,
    x: (size.width - layout.width * scale) / 2,
    y: free.top + (height - layout.height * scale) / 2,
  };
}

/** The stage of the Cabling view with its controls and the status bar. */
export default function CablingViewport() {
  const props = useCablingViewProps();
  const { patterns, cabling, dispatch, ui, onUiChange } = props;
  const view = getScreenView(props);
  const { screen, chains, picked } = view;
  const isData = ui.mode === 'data';
  const rear = ui.side === 'rear';
  const layout = getStageLayout(screen, rear);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  // `plan`: the wiring the note speaks of, null until the render that has it
  const [status, setStatus] = useState<{ drawing: boolean; note: string | null; plan?: ScreenCabling | null }>({
    drawing: false,
    note: null,
  });
  // The hint after a drawing goes with its plan: an undo or a deletion takes it away
  const plan = cabling.screens[screen.id];
  if (status.note && status.plan !== plan) {
    setStatus(status.plan === null ? { ...status, plan } : { drawing: false, note: null });
  }

  // Fitted until the user moves it; the zoom then stays with the screen and its grid, also over a view switch
  const { getView, setView: keepView } = useCablingUi();
  const fitKey = `${screen.id}|${layout.width}x${layout.height}`;
  const [zoom, setZoom] = useState(() => ({ key: fitKey, view: getView(fitKey) }));
  if (zoom.key !== fitKey) setZoom({ key: fitKey, view: getView(fitKey) });
  useEffect(() => keepView(zoom.key, zoom.view), [zoom, keepView]);
  // The captions and the planning notice must not lie over the chains
  const [captionsRef, captionsSize] = useElementSize<HTMLDivElement>();
  const units = getUnitGroups(layout, chains);
  const free = {
    side: PAD.x + (units?.axis === 'rows' ? PAD.units : 0),
    top: PAD.top + (units?.axis === 'columns' ? PAD.units : 0),
    bottom: BELOW_CAPTIONS + captionsSize.height + PAD.labels,
  };
  const fitted = size.width > 0 ? fitView(layout, size, 1, free) : { x: 0, y: 0, scale: 1 };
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
  const fit = () => setView(() => fitView(layout, size, MAX_ZOOM, free));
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
  // Under the screen while there is room above the captions, else over it
  const [emptyRef, emptySize] = useElementSize<HTMLDivElement>();
  const below = transform.y + layout.height * transform.scale + EMPTY_GAP;
  const room = size.height - BELOW_CAPTIONS - captionsSize.height;
  const emptyTop = below + emptySize.height <= room ? below : (size.height - emptySize.height) / 2;
  const chip =
    picked === null
      ? ''
      : isData
        ? getDataChip(view.dataResult, picked, view.data.result.units.length)
        : getPowerChip(view.powerResult, picked);
  const gaps = view.findings.some((f) => f.kind === 'gap-jumpers');
  const [hidden, setHidden] = useState({ labels: false, lengths: false });
  const pills = !isData
    ? 'Filled pill: mains lead into the first panel, circuit and phase. Square: last panel of the circuit.'
    : chains.some((c) => c.endLabel)
      ? 'Filled pill: main port, start of the chain. Outlined box: backup port, end of the chain.'
      : 'Filled pill: main port, start of the chain.';
  const zoomForLabels = `Zoom in to read ${isData ? 'port' : 'circuit'} labels.`;
  const captions = [
    // Its line is held without chains, so that the first one does not move the fitted screen
    hidden.labels ? `${pills} ${zoomForLabels}` : pills,
    gaps
      ? 'Dashed: the jumper crosses removed panels. ' +
        (hidden.lengths
          ? 'Zoom in to read the jumper lengths.'
          : 'The figure is the distance between panel centers, the cable must be longer.')
      : '',
    !hasPanelLabels(layout, transform.scale)
      ? 'Cells under 40 px show column and row numbers on the edges instead of panel labels.'
      : '',
    units ? 'Dashed lines: from one unit to the next.' : '',
    rear ? 'Panel numbers stay the same as on the test pattern: 1,1 is now at the top right.' : '',
  ].filter(Boolean);
  const metrics = [
    ...getScreenMetrics(screen),
    ...(isData
      ? [getPortsMetric(view.data.result, cabling.controller.backup)].filter((m): m is string => m !== null)
      : getPowerMetrics(view.powerResult)),
  ];
  const hint = status.drawing
    ? 'Release to keep. Drag back to take panels off.'
    : (status.note ??
      (picked !== null
        ? `Drag from the end of ${chains[picked]!.label.split(' ')[0]} to extend it, elsewhere for a new chain.`
        // Without the limit of a port there is nothing to draw against yet
        : isData && !view.data.result.capacity
          ? ''
          : `Drag across panels to draw a ${isData ? 'chain' : 'circuit'}`));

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
          onStatus={(next) => setStatus({ ...next, plan: null })}
          onHidden={setHidden}
        />

        <div className="absolute top-3 left-3 flex flex-col items-start gap-2">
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
          />
          {chip && <p className="rounded-control bg-panel px-2.5 py-1 text-caption text-fg tabular">{chip}</p>}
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

        <div
          ref={emptyRef}
          className="pointer-events-none absolute inset-x-6 flex justify-center"
          style={{ top: emptyTop }}
        >
          {empty && (
            <div className="rounded-control bg-panel/90 px-4 py-3 text-center">
              <p className="text-title font-semibold text-fg">{empty.title}</p>
              <p className="mt-1 text-body text-fg-muted">{empty.text}</p>
            </div>
          )}
        </div>

        <div
          ref={captionsRef}
          className="pointer-events-none absolute inset-x-6 bottom-14 flex flex-col items-center gap-1 text-center"
        >
          {captions.map((caption, i) => (
            <p
              key={caption}
              className={`rounded-control-sm bg-app/85 px-2 text-caption text-fg-muted ${
                i === 0 && chains.length === 0 ? 'invisible' : ''
              }`}
            >
              {caption}
            </p>
          ))}
          {!isData && (
            <p className="flex max-w-3xl items-start gap-2 rounded-control-sm bg-app/85 px-2 text-left text-caption text-fg-subtle">
              <Info size={14} aria-hidden className="mt-px shrink-0" />
              {PLANNING_NOTICE}
            </p>
          )}
        </div>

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
        notices={view.notices}
        hint={hint}
        shortcutsTitle="Cabling shortcuts"
        shortcuts={CABLING_SHORTCUTS}
      />
    </div>
  );
}
