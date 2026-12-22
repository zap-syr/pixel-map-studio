import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useElementSize, type Size } from '../../hooks/useElementSize';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import { useViewportZoom } from '../../hooks/useViewportZoom';
import { STAGE_FONT, drawSurfaceOverlay } from '../../lib/drawStageOverlay';
import { getSurfaceMetrics, getSurfaceNotices, type SurfaceMetrics } from '../../lib/projection';
import { getSurfaceRaster, releaseSurfaceRaster } from '../../lib/projectionRaster';
import { getCursorHint, getStageFit, getSurfaceOverlay } from '../../lib/surfaceStage';
import { describeStage, describeSurfaceNotice, getSurfaceStatus } from '../../lib/surfaceText';
import type { ViewTransform } from '../../lib/viewZoom';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import { SURFACES_SHORTCUTS } from '../viewport/shortcutRows';
import ViewportStatusBar from '../viewport/ViewportStatusBar';
import ZoomToolbar from '../viewport/ZoomToolbar';

interface Scene {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  view: ViewTransform;
  size: Size;
}

function paintStage(canvas: HTMLCanvasElement, { surface, metrics, view, size }: Scene): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !(view.scale > 0)) return;
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(size.width * dpr);
  const height = Math.round(size.height * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const raster = getSurfaceRaster(surface);
  // Pixels stay sharp when zoomed into a picture at native resolution; a reduced one is smoothed
  ctx.imageSmoothingEnabled = view.scale * dpr < 2 * raster.scale || raster.scale < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(raster.wall, view.x, view.y, metrics.width * view.scale, metrics.height * view.scale);

  // Without projectors the image is shown as it is exported; its own scale has the meters
  if (metrics.simple) return;
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const palette = { text: color('--text-1'), muted: color('--text-2'), warning: color('--warning') };
  ctx.font = STAGE_FONT;
  const overlay = getSurfaceOverlay(surface, metrics, view, size, palette, (text) => ctx.measureText(text).width);
  drawSurfaceOverlay(ctx, overlay, size, {
    background: color('--bg-app'),
    text: palette.text,
    warning: palette.warning,
  });
}

/**
 * Paints the latest scene at most once per frame. The paint runs after the frame has been shown, so a typed
 * character appears before a heavy picture is drawn, and states that came in meanwhile are skipped.
 */
function usePainter(canvasRef: React.RefObject<HTMLCanvasElement | null>, scene: Scene, redraw: string) {
  const latest = useRef(scene);
  const frame = useRef(0);
  const timer = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    latest.current = scene;
  });

  const { surface, view, size } = scene;
  useEffect(() => {
    if (pending.current) return;
    pending.current = true;
    frame.current = requestAnimationFrame(() => {
      timer.current = window.setTimeout(() => {
        pending.current = false;
        if (canvasRef.current) paintStage(canvasRef.current, latest.current);
      });
    });
  }, [canvasRef, surface, view.x, view.y, view.scale, size, redraw]);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(timer.current);
      pending.current = false;
      releaseSurfaceRaster();
    },
    [],
  );
}

/** Redraws once the interface font of the overlay has loaded. */
function useFontsLoaded(): boolean {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    void document.fonts.load(STAGE_FONT).then(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, []);
  return loaded;
}

/** The test pattern of the active surface on its wall, with zoom and pan, and the status bar under it. */
export default function SurfaceStage() {
  const { activeSurface: surface } = useSurfaces();
  const { getStageView, setStageView } = useSurfacesUi();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const metrics = useMemo(() => getSurfaceMetrics(surface), [surface]);
  const logoVersion = useLogoImagesVersion();
  const fontsLoaded = useFontsLoaded();
  const [hint, setHint] = useState<string | null>(null);

  const { view, startPan, toolbar } = useViewportZoom({
    containerRef,
    containerSize: size,
    // A manual zoom belongs to one surface and one geometry, like in the Screens preview
    viewKey: `${surface.id}|${metrics.width}x${metrics.height}`,
    fitView: getStageFit(size, surface, metrics),
    getStored: getStageView,
    setStored: setStageView,
  });

  usePainter(canvasRef, { surface, metrics, view, size }, `${logoVersion}|${fontsLoaded}`);

  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHint(getCursorHint(surface, metrics, view, { x: e.clientX - box.left, y: e.clientY - box.top }));
  };

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={containerRef}
          className="absolute inset-0 select-none overflow-hidden"
          onMouseDown={startPan}
          onMouseMove={onMouseMove}
          onMouseLeave={() => setHint(null)}
        >
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={describeStage(surface, metrics)}
            className="absolute inset-0 h-full w-full"
          />
        </div>
        <ZoomToolbar {...toolbar} />
      </div>
      <ViewportStatusBar
        metrics={getSurfaceStatus(metrics)}
        notices={getSurfaceNotices(surface, metrics).map(describeSurfaceNotice)}
        hint={hint ?? undefined}
        shortcutsTitle="Surfaces shortcuts"
        shortcuts={SURFACES_SHORTCUTS}
      />
    </div>
  );
}
