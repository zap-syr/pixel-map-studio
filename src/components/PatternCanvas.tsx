import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { PatternConfig } from '../types/pattern';
import { formatResolution, getCanvasLimitError, getPreviewPanelRes, getTotalResolution } from '../lib/calc';
import { drawPattern } from '../lib/drawPattern';
import { getPanelAtPoint, hasSameGeometry, isPanelRemoved, panelKey } from '../lib/panels';
import { getScreenMetrics } from '../lib/screenLabels';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useElementSize } from '../hooks/useElementSize';
import { useLogoImagesVersion } from '../hooks/useLogoImagesVersion';
import { useViewportZoom } from '../hooks/useViewportZoom';
import { useUnits } from '../store/appSettingsStore';
import { beginGesture, endGesture } from '../store/historyStamp';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import { SCREENS_SHORTCUTS } from './viewport/shortcutRows';
import ViewportStatusBar, { type StatusNotice } from './viewport/ViewportStatusBar';
import ZoomToolbar from './viewport/ZoomToolbar';

/** Ctrl + drag: every panel under the cursor is forced into the same state as the first one. */
interface PaintGesture {
  removed: boolean;
  last: string;
}

interface PatternCanvasProps {
  config: PatternConfig;
}

export default function PatternCanvas({ config }: PatternCanvasProps) {
  const { togglePanel } = usePatterns();
  const units = useUnits();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, containerSize] = useElementSize<HTMLDivElement>();
  const pattern = useDebouncedValue(config, 80);
  const logoVersion = useLogoImagesVersion();

  // Real resolution (what the exported PNG has)
  const real = getTotalResolution(pattern);

  // The preview is drawn with cells in the physical proportions of the panel (size in mm).
  // Only the cells follow the panel size; circles and texts are drawn undistorted.
  const previewPanel = getPreviewPanelRes(pattern);
  const previewPattern: PatternConfig = { ...pattern, panelResX: previewPanel.x, panelResY: previewPanel.y };
  const view = getTotalResolution(previewPattern);

  const error = getCanvasLimitError(real.width, real.height) ?? getCanvasLimitError(view.width, view.height);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || error) return;
    canvas.width = view.width;
    canvas.height = view.height;
    const ctx = canvas.getContext('2d');
    if (ctx) drawPattern(ctx, previewPattern, { resolutionStamp: formatResolution(pattern), markRemovedPanels: true });
    // previewPattern is derived from pattern, so depending on pattern is enough;
    // logoVersion redraws once a custom logo image has been decoded
  }, [pattern, view.width, view.height, error, logoVersion]);

  // Fit-to-area view, used until the user zooms or pans
  const fitScale =
    !error && containerSize.width > 0 && containerSize.height > 0
      ? Math.min(containerSize.width / view.width, containerSize.height / view.height)
      : 0;
  // The manual view is mirrored above this component, so a round trip to the Canvas view keeps it
  const { getPreviewView, setPreviewView } = useScreensUi();
  const {
    view: current,
    startPan,
    toolbar,
  } = useViewportZoom({
    containerRef,
    containerSize,
    viewKey: `${pattern.id}|${view.width}x${view.height}`,
    fitView: {
      scale: fitScale,
      x: (containerSize.width - view.width * fitScale) / 2,
      y: (containerSize.height - view.height * fitScale) / 2,
    },
    getStored: getPreviewView,
    setStored: setPreviewView,
  });

  const gestureRef = useRef<PaintGesture | null>(null);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);

  // Track the Ctrl key (hover highlight) and end gestures wherever the mouse is released
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Control') setCtrlHeld(e.type === 'keydown');
    };
    const onUp = () => {
      if (!gestureRef.current) return;
      gestureRef.current = null;
      endGesture();
    };
    // Another window taking over reports no release
    const onBlur = () => {
      setCtrlHeld(false);
      onUp();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mouseup', onUp);
      onUp();
    };
  }, []);

  /** Panel under a mouse position, using the real on-screen size of the canvas (so zoom and pan are included). */
  const getPanelAt = (clientX: number, clientY: number) => {
    // The picture lags the form by the debounce: right after a grid change it still shows the old grid, and a
    // click there would toggle a panel the user did not aim at
    if (!hasSameGeometry(config, pattern)) return null;
    const box = canvasRef.current?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0) return null;
    return getPanelAtPoint(((clientX - box.left) / box.width) * view.width, ((clientY - box.top) / box.height) * view.height, {
      cols: pattern.cols,
      rows: pattern.rows,
      panelWidth: previewPanel.x,
      panelHeight: previewPanel.y,
    });
  };

  const handleMouseDown = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (error || startPan(e)) return;
    if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
      // Ctrl + click: remove or restore a panel; dragging paints the same state over more panels
      const panel = getPanelAt(e.clientX, e.clientY);
      if (!panel) return;
      const removed = !isPanelRemoved(pattern.removedPanels, panel.row, panel.col);
      gestureRef.current = { removed, last: panelKey(panel.row, panel.col) };
      // The whole stroke is one step of the history
      beginGesture();
      togglePanel(pattern.id, panel.row, panel.col, removed);
    }
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (error) return;
    const panel = e.ctrlKey || e.metaKey ? getPanelAt(e.clientX, e.clientY) : null;
    setHover((prev) => (prev?.row === panel?.row && prev?.col === panel?.col ? prev : panel));

    const g = gestureRef.current;
    if (!g || !panel || (e.buttons & 1) === 0) return;
    const key = panelKey(panel.row, panel.col);
    if (key === g.last) return;
    g.last = key;
    togglePanel(pattern.id, panel.row, panel.col, g.removed);
  };

  const pixelAspectDiffers = pattern.panelResX * pattern.physicalHeightMm !== pattern.panelResY * pattern.physicalWidthMm;
  const showHover = ctrlHeld && hover && current.scale > 0;
  const hoverRemoved = showHover ? isPanelRemoved(pattern.removedPanels, hover.row, hover.col) : false;
  const notices: StatusNotice[] = pixelAspectDiffers
    ? [
        {
          id: 'cell-aspect',
          text: 'Preview cells follow the panel size in mm',
          details: `The preview cells follow the panel size in mm (${pattern.physicalWidthMm} x ${pattern.physicalHeightMm}), but the PNG uses the panel resolution (${pattern.panelResX} x ${pattern.panelResY} px). Set a matching resolution for identical cells.`,
        },
      ]
    : [];

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      {/* The gap above the status bar belongs to this box, so the toolbar sits at the same height as on the canvas */}
      <div className="relative flex min-h-0 flex-1 flex-col px-pad pt-pad pb-2">
        <div
          ref={containerRef}
          className="relative min-h-0 flex-1 select-none overflow-hidden"
          style={{ cursor: ctrlHeld && !error ? 'crosshair' : undefined }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHover(null)}
        >
          {error ? (
            <div className="flex h-full items-center justify-center">
              <p className="max-w-md rounded-control border border-danger/40 bg-(--danger-bg) p-4 text-center text-body text-danger">
                {error}
              </p>
            </div>
          ) : (
            <div
              className="absolute left-0 top-0 shadow-lg shadow-black/50"
              style={{
                width: view.width,
                height: view.height,
                // Stays mounted before the container is measured so the canvas is drawn right away
                visibility: current.scale > 0 ? 'visible' : 'hidden',
                transform: `translate(${current.x}px, ${current.y}px) scale(${current.scale})`,
                transformOrigin: '0 0',
              }}
            >
              <canvas
                ref={canvasRef}
                role="img"
                aria-label={`Preview of ${pattern.screenName || 'untitled'} test pattern, ${real.width} by ${real.height} pixels`}
                className="block h-full w-full"
                style={{ imageRendering: current.scale > 1 ? 'pixelated' : 'auto' }}
              />
              {showHover && (
                <div
                  className="pointer-events-none absolute"
                  style={{
                    left: (hover.col - 1) * previewPanel.x,
                    top: (hover.row - 1) * previewPanel.y,
                    width: previewPanel.x,
                    height: previewPanel.y,
                    boxSizing: 'border-box',
                    border: `${3 / current.scale}px solid ${hoverRemoved ? '#34d399' : '#f87171'}`,
                    background: hoverRemoved ? 'rgba(52, 211, 153, 0.15)' : 'rgba(248, 113, 113, 0.15)',
                  }}
                />
              )}
            </div>
          )}
        </div>

        {!error && <ZoomToolbar {...toolbar} />}
      </div>
      <ViewportStatusBar
        metrics={getScreenMetrics(pattern, units)}
        notices={error ? [] : notices}
        hint={showHover ? `Panel ${panelKey(hover.row, hover.col)}: click to ${hoverRemoved ? 'restore' : 'remove'} it` : undefined}
        shortcutsTitle="Preview shortcuts"
        shortcuts={SCREENS_SHORTCUTS}
      />
    </div>
  );
}
