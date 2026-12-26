import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useElementSize } from '../../hooks/useElementSize';
import type { Size } from '../../types/canvas';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import { useViewportZoom } from '../../hooks/useViewportZoom';
import { STAGE_FONT, drawSurfaceOverlay } from '../../lib/drawStageOverlay';
import { getSurfaceMetrics, getSurfaceNotices, type SurfaceMetrics } from '../../lib/projection';
import { getSurfaceRaster } from '../../lib/projectionRaster';
import { getStageViewKey } from '../../lib/projectorStage';
import { getCursorHint, getStageFit, getSurfaceOverlay } from '../../lib/surfaceStage';
import { describeStage, describeSurfaceNotice, getSurfaceStatus } from '../../lib/surfaceText';
import type { Units } from '../../lib/units';
import type { ViewTransform } from '../../lib/viewZoom';
import { useUnits } from '../../store/appSettingsStore';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import { SURFACES_SHORTCUTS } from '../viewport/shortcutRows';
import StageFrame from './StageFrame';
import { prepareCanvas, useFontsLoaded, useStagePainter } from './useStagePainter';

interface Scene {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  view: ViewTransform;
  size: Size;
  units: Units;
}

function paintStage(canvas: HTMLCanvasElement, { surface, metrics, view, size, units }: Scene): void {
  if (!(view.scale > 0)) return;
  const ctx = prepareCanvas(canvas, size);
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;

  const raster = getSurfaceRaster(surface, units);
  // Pixels stay sharp when zoomed into a picture at native resolution; a reduced one is smoothed
  ctx.imageSmoothingEnabled = view.scale * dpr < 2 * raster.scale || raster.scale < 1;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(raster.wall, view.x, view.y, metrics.width * view.scale, metrics.height * view.scale);

  // Without projectors the image is shown as it is exported; its own edge scale has the lengths
  if (metrics.simple) return;
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue(name).trim();
  const palette = { text: color('--text-1'), muted: color('--text-2'), warning: color('--warning') };
  ctx.font = STAGE_FONT;
  const measure = (text: string) => ctx.measureText(text).width;
  const overlay = getSurfaceOverlay(surface, metrics, view, size, palette, measure, units);
  drawSurfaceOverlay(ctx, overlay, size, {
    background: color('--bg-app'),
    text: palette.text,
    warning: palette.warning,
  });
}

/** The test pattern of the active surface on its wall, with zoom and pan, and the status bar under it. */
export default function SurfaceStage({ slide }: { slide: ReactNode }) {
  const { activeSurface: surface } = useSurfaces();
  const { getStageView, setStageView } = useSurfacesUi();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const metrics = useMemo(() => getSurfaceMetrics(surface), [surface]);
  const logoVersion = useLogoImagesVersion();
  const fontsLoaded = useFontsLoaded();
  const units = useUnits();
  const [hint, setHint] = useState<string | null>(null);

  const { view, startPan, toolbar } = useViewportZoom({
    containerRef,
    containerSize: size,
    // A manual zoom belongs to one surface and one geometry, like in the Screens preview
    viewKey: getStageViewKey('surfaces', surface.id, metrics),
    fitView: getStageFit(size, surface, metrics),
    getStored: getStageView,
    setStored: setStageView,
  });

  useStagePainter(
    canvasRef,
    { surface, metrics, view, size, units },
    paintStage,
    surface,
    `${view.x}|${view.y}|${view.scale}|${size.width}x${size.height}|${logoVersion}|${fontsLoaded}|${units}`,
  );

  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setHint(getCursorHint(surface, metrics, view, { x: e.clientX - box.left, y: e.clientY - box.top }, units));
  };

  return (
    <StageFrame
      containerRef={containerRef}
      containerProps={{ onMouseDown: startPan, onMouseMove, onMouseLeave: () => setHint(null) }}
      toolbar={toolbar}
      status={{
        metrics: getSurfaceStatus(metrics),
        notices: getSurfaceNotices(surface, metrics).map((notice) => describeSurfaceNotice(notice, units)),
        hint: hint ?? undefined,
        shortcutsTitle: 'Surfaces shortcuts',
        shortcuts: SURFACES_SHORTCUTS,
      }}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={describeStage(surface, metrics)}
        className="absolute inset-0 h-full w-full"
      />
      {slide}
    </StageFrame>
  );
}
