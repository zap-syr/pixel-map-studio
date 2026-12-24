import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';
import { setPanCursor } from '../lib/panCursor';
import { BUTTON_ZOOM_STEP, setViewScaleAround, zoomViewAround, type ViewTransform } from '../lib/viewZoom';
import { useViewportCommands } from './useViewportCommands';
import type { Size } from '../types/canvas';

const MIN_SCALE = 0.05;
const MAX_SCALE = 8;
const WHEEL_STEP = 1.1;

/** Zoom/pan chosen by the user; only valid while `key` matches the current content. */
export interface ManualView {
  key: string;
  view: ViewTransform;
}

interface ViewportZoomOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  containerSize: Size;
  /** Names the content and its size: a manual view of another content is ignored. */
  viewKey: string;
  /** The fit-to-area view, used until the user zooms or pans. Scale 0 while there is nothing to show. */
  fitView: ViewTransform;
  /** Where the manual view is kept above the component, so it survives a view switch. */
  getStored: () => ManualView | null;
  setStored: (view: ManualView | null) => void;
}

/**
 * Zoom and pan of a preview: wheel around the cursor, middle button pan, toolbar buttons and the zoom keys.
 * Shared by the Screens preview and the Surfaces stage so they behave alike.
 */
export function useViewportZoom({ containerRef, containerSize, viewKey, fitView, getStored, setStored }: ViewportZoomOptions) {
  const [manual, setManualState] = useState<ManualView | null>(getStored);
  const setManual = useCallback(
    (next: ManualView | null) => {
      setStored(next);
      setManualState(next);
    },
    [setStored],
  );
  const current = manual && manual.key === viewKey ? manual.view : fitView;
  // Fit is always reachable: tiny content fits above MAX_SCALE and huge content below MIN_SCALE
  const minScale = Math.min(MIN_SCALE, fitView.scale || MIN_SCALE);
  const maxScale = Math.max(MAX_SCALE, fitView.scale);

  // Latest values for the native/window listeners below
  const latest = useRef({ current, viewKey, minScale, maxScale });
  useEffect(() => {
    latest.current = { current, viewKey, minScale, maxScale };
  });

  // Mouse wheel zooms around the cursor (native listener: it must be non-passive to prevent page scrolling)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { current: v, viewKey: key, minScale: min, maxScale: max } = latest.current;
      if (!(v.scale > 0)) return;
      const box = container.getBoundingClientRect();
      const anchor = { x: e.clientX - box.left, y: e.clientY - box.top };
      setManual({ key, view: zoomViewAround(v, e.deltaY < 0 ? WHEEL_STEP : 1 / WHEEL_STEP, anchor, min, max) });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [containerRef, setManual]);

  const panRef = useRef<{ startX: number; startY: number; view: ViewTransform; key: string } | null>(null);

  // The pan goes on and ends wherever the mouse is
  useEffect(() => {
    const end = () => {
      if (!panRef.current) return;
      panRef.current = null;
      setPanCursor(false);
    };
    const onMove = (e: MouseEvent) => {
      const g = panRef.current;
      if (!g) return;
      // A release that was not reported: the middle button is no longer down
      if ((e.buttons & 4) === 0) {
        end();
        return;
      }
      setManual({ key: g.key, view: { ...g.view, x: g.view.x + e.clientX - g.startX, y: g.view.y + e.clientY - g.startY } });
    };
    // Only the middle button ends the pan, not a click of another one in between
    const onUp = (e: MouseEvent) => {
      if (e.button === 1) end();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    // Over a disabled control there is no mouseup, only pointerup; another window taking over reports neither
    window.addEventListener('pointerup', onUp);
    window.addEventListener('blur', end);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('blur', end);
      // A view switch in the middle of a pan
      end();
    };
  }, [setManual]);

  /** Starts a pan when the middle button was pressed; returns false for other buttons. */
  const startPan = (e: ReactMouseEvent<HTMLElement>): boolean => {
    if (e.button !== 1) return false;
    e.preventDefault();
    panRef.current = { startX: e.clientX, startY: e.clientY, view: current, key: viewKey };
    setPanCursor(true);
    return true;
  };

  // Toolbar buttons and keys zoom around the center of the preview area
  const center = () => ({ x: containerSize.width / 2, y: containerSize.height / 2 });
  const zoomBy = (factor: number) => {
    if (!(current.scale > 0)) return;
    setManual({ key: viewKey, view: zoomViewAround(current, factor, center(), minScale, maxScale) });
  };
  const zoomTo = (scale: number) => {
    if (!(current.scale > 0)) return;
    setManual({ key: viewKey, view: setViewScaleAround(current, scale, center(), minScale, maxScale) });
  };
  const zoomIn = () => zoomBy(BUTTON_ZOOM_STEP);
  const zoomOut = () => zoomBy(1 / BUTTON_ZOOM_STEP);
  const fit = () => setManual(null);
  const actualSize = () => zoomTo(1);
  const canZoomIn = current.scale < maxScale;
  const canZoomOut = current.scale > minScale;
  // Nothing to zoom: no preview for a broken pattern, a surface that is not split in the Projectors view
  const zoomable = fitView.scale > 0 && current.scale > 0;
  useViewportCommands({ zoomIn, zoomOut, fit, actualSize, zoomable, canZoomIn, canZoomOut });

  return {
    view: current,
    startPan,
    /** Props of the shared ZoomToolbar. */
    toolbar: {
      scale: current.scale,
      onZoomIn: zoomIn,
      onZoomOut: zoomOut,
      onFit: fit,
      onActualSize: actualSize,
      onZoomTo: zoomTo,
      canZoomIn,
      canZoomOut,
      fitTooltip: 'Fit to window',
    },
  };
}
