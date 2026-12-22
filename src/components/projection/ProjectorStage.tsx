import { useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useElementSize, type Size } from '../../hooks/useElementSize';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import { useSelectProjector } from '../../hooks/useSelectProjector';
import { useViewportZoom } from '../../hooks/useViewportZoom';
import {
  getProjectorName,
  getSurfaceMetrics,
  getSurfaceNotices,
  modePatch,
  type SurfaceMetrics,
} from '../../lib/projection';
import { getSurfaceRaster } from '../../lib/projectionRaster';
import { getProjectorKey, getSelectedProjector } from '../../lib/projectorKeys';
import { getOutputLayout, getStageViewKey, hitOutput, toScreen } from '../../lib/projectorStage';
import { describeOutputs, describeSeam, getProjectorStatus } from '../../lib/projectorText';
import { describeSurfaceNotice } from '../../lib/surfaceText';
import type { ViewTransform } from '../../lib/viewZoom';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import type { SurfaceConfig } from '../../types/surface';
import Button from '../ui/Button';
import { PROJECTORS_SHORTCUTS } from '../viewport/shortcutRows';
import StageFrame from './StageFrame';
import { prepareCanvas, useFontsLoaded, useStagePainter } from './useStagePainter';

const NAME_FONT = '600 13px "Inter Variable", "Segoe UI", system-ui, sans-serif';
const SEAM_FONT = '400 12px "Inter Variable", "Segoe UI", system-ui, sans-serif';

interface Scene {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  view: ViewTransform;
  size: Size;
  selected: number;
}

/** Every output as its PNG, with its name and blended edges above it. */
function paintStage(canvas: HTMLCanvasElement, { surface: s, metrics, view, size, selected }: Scene): void {
  if (!(view.scale > 0)) return;
  const ctx = prepareCanvas(canvas, size);
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue(name).trim();

  const raster = getSurfaceRaster(s);
  ctx.imageSmoothingEnabled = view.scale * dpr < 2 * raster.scale || raster.scale < 1;
  ctx.imageSmoothingQuality = 'high';

  getOutputLayout(size, metrics).rects.forEach((world, index) => {
    const { x, y, width, height } = toScreen(view, world);
    const image = raster.output[index];
    const crop = metrics.crops[index];
    if (!image || !crop) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, width, height);
    ctx.drawImage(image, x, y, width, height);

    const on = index === selected;
    ctx.strokeStyle = color(on ? '--accent' : '--border-popover');
    ctx.lineWidth = on ? 3 : 1;
    const out = on ? 2.5 : 0.5;
    ctx.strokeRect(x - out, y - out, width + out * 2, height + out * 2);

    // The line above an output never runs into its neighbor
    ctx.save();
    ctx.beginPath();
    ctx.rect(x - 3, y - 34, width + 6, 30);
    ctx.clip();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = NAME_FONT;
    ctx.fillStyle = color('--text-1');
    const name = getProjectorName(s, index);
    const nameWidth = ctx.measureText(name).width;
    ctx.fillText(name, x, y - 17);
    ctx.font = SEAM_FONT;
    ctx.fillStyle = color('--text-2');
    const seam = describeSeam(metrics, crop, s.blendRamps);
    if (nameWidth + 12 + ctx.measureText(seam).width <= width) ctx.fillText(seam, x + nameWidth + 12, y - 16.5);
    ctx.restore();
  });
}

/**
 * The outputs of the active surface side by side, with zoom and pan; a click selects a projector. A surface
 * without projectors offers to split it.
 */
export default function ProjectorStage({ slide }: { slide: ReactNode }) {
  const { activeSurface: surface, updateSurface } = useSurfaces();
  const { chosen, getStageView, setStageView } = useProjectorsUi();
  const select = useSelectProjector();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const metrics = useMemo(() => getSurfaceMetrics(surface), [surface]);
  const logoVersion = useLogoImagesVersion();
  const fontsLoaded = useFontsLoaded();
  const [hover, setHover] = useState<{ surfaceId: string; text: string } | null>(null);

  const split = !metrics.simple;
  const selected = getSelectedProjector(surface, chosen);
  const layout = getOutputLayout(size, metrics);

  const { view, startPan, toolbar } = useViewportZoom({
    containerRef,
    containerSize: size,
    viewKey: getStageViewKey('projectors', surface.id, metrics),
    fitView: split ? layout.fitView : { scale: 0, x: 0, y: 0 },
    getStored: getStageView,
    setStored: setStageView,
  });

  useStagePainter(
    canvasRef,
    { surface, metrics, view, size, selected },
    paintStage,
    surface,
    `${view.x}|${view.y}|${view.scale}|${size.width}x${size.height}|${selected}|${logoVersion}|${fontsLoaded}`,
  );

  const hitAt = (e: MouseEvent<HTMLDivElement>) => {
    if (!split) return null;
    const box = e.currentTarget.getBoundingClientRect();
    return hitOutput(layout.rects, view, { x: e.clientX - box.left, y: e.clientY - box.top });
  };

  const onMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const hit = hitAt(e);
    setHover(hit && { surfaceId: surface.id, text: `${getProjectorName(surface, hit.index)}: x ${hit.x}, y ${hit.y} px` });
    // The pan sets its own cursor while the middle button is down
    if (e.buttons === 0) e.currentTarget.style.cursor = hit ? 'pointer' : '';
  };

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const hit = hitAt(e);
    if (hit) select(surface.id, hit.index);
  };

  const splitSurface = () => {
    updateSurface(surface.id, modePatch(surface, 'projectors'));
    // The button goes away with the empty state: the new row takes the focus
    requestAnimationFrame(() => {
      const key = getProjectorKey(surface.id, selected);
      document.querySelector<HTMLElement>(`[data-projector-key="${key}"] [data-row-main]`)?.focus();
    });
  };

  const name = surface.name || 'Untitled';

  return (
    <StageFrame
      containerRef={containerRef}
      containerProps={{ onMouseDown: startPan, onMouseMove, onClick, onMouseLeave: () => setHover(null) }}
      toolbar={{ ...toolbar, disabled: !split }}
      status={{
        metrics: getProjectorStatus(metrics),
        notices: split ? getSurfaceNotices(surface, metrics).map(describeSurfaceNotice) : [],
        hint: split && hover?.surfaceId === surface.id ? hover.text : undefined,
        shortcutsTitle: 'Projectors shortcuts',
        shortcuts: PROJECTORS_SHORTCUTS,
      }}
    >
      {split ? (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={describeOutputs(name, metrics)}
          className="absolute inset-0 h-full w-full"
        />
      ) : (
        // Ends above the zoom toolbar
        <div className="absolute inset-x-0 top-0 bottom-16 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <h2 className="max-w-full text-base leading-6 font-semibold wrap-anywhere text-fg">{name} has no projectors</h2>
          <p className="mb-2 max-w-[400px] text-body text-pretty text-fg-muted">
            The whole surface is one image. Split it when several projectors share the surface: every projector then
            gets its own output here.
          </p>
          <Button variant="primary" className="max-w-full" onClick={splitSurface}>
            <span className="truncate">Split {name} between projectors</span>
          </Button>
        </div>
      )}
      {slide}
    </StageFrame>
  );
}
