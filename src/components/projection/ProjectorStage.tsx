import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { useElementSize } from '../../hooks/useElementSize';
import { useLogoImagesVersion } from '../../hooks/useLogoImagesVersion';
import { useSelectProjector } from '../../hooks/useSelectProjector';
import { useViewportZoom, type ManualView } from '../../hooks/useViewportZoom';
import {
  getProjectorName,
  getSurfaceMetrics,
  getSurfaceNotices,
  splitPatch,
  type SurfaceMetrics,
} from '../../lib/projection';
import { STAGE_FONT_FAMILY } from '../../lib/drawStageOverlay';
import { getSurfaceRaster } from '../../lib/projectionRaster';
import { getProjectorKey, getSelectedProjector } from '../../lib/projectorKeys';
import { getOutputLayout, getStageViewKey, hitOutput, toScreen, type Gap } from '../../lib/projectorStage';
import { describeOutputs, describeSeam, ellipsize, getProjectorStatus } from '../../lib/projectorText';
import { describeSurfaceNotice } from '../../lib/surfaceText';
import type { Units } from '../../lib/units';
import type { ViewTransform } from '../../lib/viewZoom';
import { useUnits } from '../../store/appSettingsStore';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import type { Size } from '../../types/canvas';
import type { SurfaceConfig } from '../../types/surface';
import Button from '../ui/Button';
import { PROJECTORS_SHORTCUTS } from '../viewport/shortcutRows';
import StageFrame from './StageFrame';
import { useSharpOutput, type SharpOutput } from './useSharpOutput';
import { prepareCanvas, useFontsLoaded, useStagePainter } from './useStagePainter';

const NAME_FONT = `600 13px ${STAGE_FONT_FAMILY}`;
const SEAM_FONT = `400 12px ${STAGE_FONT_FAMILY}`;

interface Scene {
  surface: SurfaceConfig;
  metrics: SurfaceMetrics;
  view: ViewTransform;
  size: Size;
  gap: Gap;
  selected: number;
  /** The selected projector on its own; used when its key is `sharpKey`. */
  sharp: RefObject<SharpOutput | null>;
  sharpKey: string;
  units: Units;
}

/** Every output as its PNG, with its name and blended edges above it. */
function paintStage(canvas: HTMLCanvasElement, scene: Scene): void {
  const { surface: s, metrics, view, size, gap, selected } = scene;
  if (!(view.scale > 0)) return;
  const ctx = prepareCanvas(canvas, size);
  if (!ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const style = getComputedStyle(canvas);
  const color = (name: string) => style.getPropertyValue(name).trim();

  const raster = getSurfaceRaster(s, scene.units);
  ctx.imageSmoothingQuality = 'high';
  const own = scene.sharp.current?.key === scene.sharpKey ? scene.sharp.current : null;
  const rects = getOutputLayout(size, metrics, gap).rects;

  // The overlap texts of all outputs are written the same way: in full, short, or not at all
  const fits = (short: boolean) =>
    rects.every((world, index) => {
      const crop = metrics.crops[index];
      if (!crop) return true;
      const { width } = toScreen(view, world);
      ctx.font = NAME_FONT;
      const name = ellipsize(getProjectorName(s, index), width, (text) => ctx.measureText(text).width);
      const nameWidth = ctx.measureText(name).width;
      ctx.font = SEAM_FONT;
      return nameWidth + 12 + ctx.measureText(describeSeam(metrics, crop, s.blendRamps, short)).width <= width;
    });
  const seamShort = !fits(false);
  const seamShown = !seamShort || fits(true);

  rects.forEach((world, index) => {
    const { x, y, width, height } = toScreen(view, world);
    const crop = metrics.crops[index];
    const sharp = index === selected ? own : null;
    const image = sharp?.canvas ?? raster.output[index];
    if (!image || !crop) return;
    const imageScale = sharp?.scale ?? raster.scale;
    // Pixels stay sharp when zoomed into a picture at native resolution; a reduced one is smoothed
    ctx.imageSmoothingEnabled = view.scale * dpr < 2 * imageScale || imageScale < 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(x, y, width, height);
    if (sharp && Math.abs(sharp.scale - view.scale * dpr) < 1e-4) {
      // Drawn for exactly this size: on whole device pixels it is not resampled at all
      const snap = (v: number) => Math.round(v * dpr) / dpr;
      ctx.drawImage(image, snap(x), snap(y), image.width / dpr, image.height / dpr);
    } else {
      ctx.drawImage(image, x, y, width, height);
    }

    const on = index === selected;
    ctx.strokeStyle = color(on ? '--accent-text' : '--border-popover');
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
    const measure = (text: string) => ctx.measureText(text).width;
    const name = ellipsize(getProjectorName(s, index), width, measure);
    const nameWidth = measure(name);
    ctx.fillText(name, x, y - 17);
    ctx.font = SEAM_FONT;
    ctx.fillStyle = color('--text-2');
    if (seamShown) ctx.fillText(describeSeam(metrics, crop, s.blendRamps, seamShort), x + nameWidth + 12, y - 16.5);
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
  /** The gaps on screen now, kept with a view the user takes over. */
  const gapRef = useRef<Gap>({ x: 0, y: 0 });
  const keepStageView = useCallback(
    (next: ManualView | null) => {
      const stored = getStageView();
      setStageView(next && { ...next, gap: (stored?.key === next.key && stored.gap) || gapRef.current });
    },
    [getStageView, setStageView],
  );
  const select = useSelectProjector();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [containerRef, size] = useElementSize<HTMLDivElement>();
  const metrics = useMemo(() => getSurfaceMetrics(surface), [surface]);
  const logoVersion = useLogoImagesVersion();
  const fontsLoaded = useFontsLoaded();
  const units = useUnits();
  const [hover, setHover] = useState<{ surfaceId: string; text: string } | null>(null);

  const split = !metrics.simple;
  const selected = getSelectedProjector(surface, chosen);
  const fitted = getOutputLayout(size, metrics);
  const viewKey = getStageViewKey('projectors', surface.id, metrics);

  const { view, startPan, toolbar } = useViewportZoom({
    containerRef,
    containerSize: size,
    viewKey,
    fitView: split ? fitted.fitView : { scale: 0, x: 0, y: 0 },
    getStored: getStageView,
    setStored: keepStageView,
  });
  const stored = getStageView();
  const held = stored?.key === viewKey ? stored.gap : undefined;
  const layout = held ? getOutputLayout(size, metrics, held) : fitted;
  useEffect(() => {
    gapRef.current = layout.gap;
  });

  const { sharp, key: sharpKey, version } = useSharpOutput(
    surface,
    metrics,
    selected,
    view.scale * window.devicePixelRatio,
    `${logoVersion}|${fontsLoaded}`,
  );

  useStagePainter(
    canvasRef,
    { surface, metrics, view, size, gap: layout.gap, selected, sharp, sharpKey, units },
    paintStage,
    surface,
    `${view.x}|${view.y}|${view.scale}|${size.width}x${size.height}|${selected}|${logoVersion}|${fontsLoaded}|${version}|${units}`,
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
    updateSurface(surface.id, splitPatch(surface));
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
        notices: split ? getSurfaceNotices(surface, metrics).map((notice) => describeSurfaceNotice(notice, units)) : [],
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
