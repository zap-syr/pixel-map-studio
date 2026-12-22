import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { Maximize2, Scan } from 'lucide-react';
import type { PatternConfig } from '../types/pattern';
import {
  formatResolution,
  getCanvasLimitError,
  getPhysicalSizeM,
  getPreviewPanelRes,
  getTotalResolution,
} from '../lib/calc';
import { drawPattern } from '../lib/drawPattern';
import { getPanelAtPoint, isPanelRemoved, panelKey } from '../lib/panels';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useElementSize } from '../hooks/useElementSize';
import { useLogoImagesVersion } from '../hooks/useLogoImagesVersion';
import type { ManualPreviewView, PreviewViewState } from '../store/ScreensUiContext';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';

const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
const WHEEL_STEP = 1.1;

type View = PreviewViewState;

/** Zoom/pan chosen by the user; only valid while `key` matches the current pattern and grid size. */
type ManualView = ManualPreviewView;

type PointerGesture =
  | { kind: 'pan'; startX: number; startY: number; view: View; key: string }
  /** Ctrl + drag: every panel under the cursor is forced into the same state as the first one. */
  | { kind: 'paint'; removed: boolean; last: string };

interface PatternCanvasProps {
  config: PatternConfig;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function PatternCanvas({ config }: PatternCanvasProps) {
  const { togglePanel } = usePatterns();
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
  const fitView: View = {
    scale: fitScale,
    x: (containerSize.width - view.width * fitScale) / 2,
    y: (containerSize.height - view.height * fitScale) / 2,
  };
  const viewKey = `${pattern.id}|${view.width}x${view.height}`;
  // The manual view is mirrored above this component, so a round trip to the Canvas view keeps it
  const { getPreviewView, setPreviewView } = useScreensUi();
  const [manual, setManualState] = useState<ManualView | null>(getPreviewView);
  const setManual = useCallback(
    (next: ManualView | null) => {
      setPreviewView(next);
      setManualState(next);
    },
    [setPreviewView],
  );
  const current = manual && manual.key === viewKey ? manual.view : fitView;
  const minScale = Math.min(MIN_SCALE, fitScale || MIN_SCALE);

  // Latest values for the native/window listeners below
  const latest = useRef({ current, viewKey, minScale });
  useEffect(() => {
    latest.current = { current, viewKey, minScale };
  });

  // Mouse wheel zooms around the cursor (native listener: it must be non-passive to prevent page scrolling)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { current: v, viewKey: key, minScale: min } = latest.current;
      if (!(v.scale > 0)) return;
      const box = container.getBoundingClientRect();
      const px = e.clientX - box.left;
      const py = e.clientY - box.top;
      const scale = clamp(v.scale * (e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP), min, MAX_SCALE);
      const worldX = (px - v.x) / v.scale;
      const worldY = (py - v.y) / v.scale;
      setManual({ key, view: { scale, x: px - worldX * scale, y: py - worldY * scale } });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [containerRef, setManual]);

  const gestureRef = useRef<PointerGesture | null>(null);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [hover, setHover] = useState<{ row: number; col: number } | null>(null);

  // Track the Ctrl key (hover highlight) and end gestures wherever the mouse is released
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Control') setCtrlHeld(e.type === 'keydown');
    };
    const onBlur = () => setCtrlHeld(false);
    const onMove = (e: MouseEvent) => {
      const g = gestureRef.current;
      if (g?.kind !== 'pan') return;
      setManual({
        key: g.key,
        view: { ...g.view, x: g.view.x + e.clientX - g.startX, y: g.view.y + e.clientY - g.startY },
      });
    };
    const onUp = () => {
      gestureRef.current = null;
      if (containerRef.current) containerRef.current.style.cursor = '';
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKey);
    window.addEventListener('blur', onBlur);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKey);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [containerRef, setManual]);

  /** Panel under a mouse position, using the real on-screen size of the canvas (so zoom and pan are included). */
  const getPanelAt = (clientX: number, clientY: number) => {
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
    if (error) return;
    if (e.button === 1) {
      // Middle button: pan
      e.preventDefault();
      gestureRef.current = { kind: 'pan', startX: e.clientX, startY: e.clientY, view: current, key: viewKey };
      e.currentTarget.style.cursor = 'grabbing';
      return;
    }
    if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
      // Ctrl + click: remove or restore a panel; dragging paints the same state over more panels
      const panel = getPanelAt(e.clientX, e.clientY);
      if (!panel) return;
      const removed = !isPanelRemoved(pattern.removedPanels, panel.row, panel.col);
      gestureRef.current = { kind: 'paint', removed, last: panelKey(panel.row, panel.col) };
      togglePanel(pattern.id, panel.row, panel.col, removed);
    }
  };

  const handleMouseMove = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (error) return;
    const panel = e.ctrlKey || e.metaKey ? getPanelAt(e.clientX, e.clientY) : null;
    setHover((prev) => (prev?.row === panel?.row && prev?.col === panel?.col ? prev : panel));

    const g = gestureRef.current;
    if (g?.kind !== 'paint' || !panel || (e.buttons & 1) === 0) return;
    const key = panelKey(panel.row, panel.col);
    if (key === g.last) return;
    g.last = key;
    togglePanel(pattern.id, panel.row, panel.col, g.removed);
  };

  const zoomTo100 = () => {
    const v = latest.current.current;
    const cx = containerSize.width / 2;
    const cy = containerSize.height / 2;
    setManual({ key: viewKey, view: { scale: 1, x: cx - (cx - v.x) / v.scale, y: cy - (cy - v.y) / v.scale } });
  };

  const pixelAspectDiffers = pattern.panelResX * pattern.physicalHeightMm !== pattern.panelResY * pattern.physicalWidthMm;
  const physical = getPhysicalSizeM(pattern);
  const showHover = ctrlHeld && hover && current.scale > 0;
  const hoverRemoved = showHover ? isPanelRemoved(pattern.removedPanels, hover.row, hover.col) : false;

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col gap-2">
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
          (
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
          )
        )}

        {!error && (
          <div className="absolute top-2 right-2 flex items-center gap-1 rounded-control border border-popover bg-raised/90 p-1 text-caption text-fg">
            <span className="px-2 tabular text-fg-muted">{Math.round(current.scale * 100)}%</span>
            <button
              type="button"
              onClick={() => setManual(null)}
              className="flex min-h-icon-btn cursor-pointer items-center gap-1 rounded-control-sm px-2 hover:bg-hover"
            >
              <Scan size={14} aria-hidden />
              Fit
            </button>
            <button
              type="button"
              onClick={zoomTo100}
              className="flex min-h-icon-btn cursor-pointer items-center gap-1 rounded-control-sm px-2 hover:bg-hover"
            >
              <Maximize2 size={14} aria-hidden />
              100%
            </button>
          </div>
        )}
      </div>
      {!error && (
        <div className="text-center text-caption text-fg-muted">
          <p className="tabular">
            {real.width} x {real.height} px, {+physical.width.toFixed(3)} x {+physical.height.toFixed(3)} m, preview
            scale {Math.round(current.scale * 100)}%
          </p>
          <p className="text-fg-subtle">
            {showHover
              ? `Panel ${panelKey(hover.row, hover.col)}: click to ${hoverRemoved ? 'restore' : 'remove'} it`
              : 'Wheel zooms, middle button pans, Ctrl + click (or drag) removes or restores panels.'}
          </p>
          {pixelAspectDiffers && (
            <p className="text-warning">
              The preview cells follow the panel size in mm ({pattern.physicalWidthMm} x {pattern.physicalHeightMm}),
              but the PNG uses the panel resolution ({pattern.panelResX} x {pattern.panelResY} px). Set a matching
              resolution for identical cells.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
