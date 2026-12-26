import { useEffect, useLayoutEffect, useRef } from 'react';
import { getSurfaceMetrics } from '../../lib/projection';
import { getSurfaceRaster } from '../../lib/projectionRaster';
import { getOutputLayout, getSlideFrame, getStageViewKey, toScreen } from '../../lib/projectorStage';
import { getStageFit } from '../../lib/surfaceStage';
import { useUnits } from '../../store/appSettingsStore';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { ProjectionView } from '../../types/app';
import type { SurfaceConfig } from '../../types/surface';
import { prepareCanvas } from './useStagePainter';

const SLIDE_MS = 240;

interface StageSlideProps {
  /** The view that was shown before. */
  from: ProjectionView;
  surface: SurfaceConfig;
  onDone: () => void;
}

/**
 * The images on their way between their place on the wall and the row of outputs, drawn over the stage of the
 * new view for a moment. Light stays additive on the way. It takes no pointer events, so it never blocks input.
 */
export default function StageSlide({ from, surface, onDone }: StageSlideProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { getStageView: getSurfaceView } = useSurfacesUi();
  const { getStageView: getOutputView } = useProjectorsUi();
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  const units = useUnits();

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const size = { width: canvas.clientWidth, height: canvas.clientHeight };
    const metrics = getSurfaceMetrics(surface);
    const raster = getSurfaceRaster(surface, units);
    const background = getComputedStyle(canvas).getPropertyValue('--bg-app').trim();

    // Where each view has the images: at the zoom the user left it, else fitted
    const rects = (view: ProjectionView) => {
      const stored = view === 'surfaces' ? getSurfaceView() : getOutputView();
      const mine = stored?.key === getStageViewKey(view, surface.id, metrics);
      const held = view === 'projectors' && mine ? getOutputView()?.gap : undefined;
      const layout = view === 'surfaces' ? null : getOutputLayout(size, metrics, held);
      const fit = layout ? layout.fitView : getStageFit(size, surface, metrics);
      const current = stored && mine ? stored.view : fit;
      return (layout?.rects ?? metrics.crops).map((rect) => toScreen(current, rect));
    };
    const to: ProjectionView = from === 'surfaces' ? 'projectors' : 'surfaces';
    const start = rects(from);
    const end = rects(to);

    const draw = (t: number) => {
      const ctx = prepareCanvas(canvas, size);
      if (!ctx) return;
      const frame = getSlideFrame(start, end, t);
      const apart = to === 'projectors' ? frame.progress : 1 - frame.progress;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, size.width, size.height);
      ctx.fillStyle = '#000000';
      for (const r of frame.rects) ctx.fillRect(r.x, r.y, r.width, r.height);
      ctx.globalCompositeOperation = 'lighter';
      frame.rects.forEach((r, i) => {
        const light = raster.light[i];
        const output = raster.output[i];
        if (!light || !output) return;
        ctx.globalAlpha = 1 - apart;
        ctx.drawImage(light, r.x, r.y, r.width, r.height);
        ctx.globalAlpha = apart;
        ctx.drawImage(output, r.x, r.y, r.width, r.height);
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    draw(0);
    let started: number | null = null;
    let handle = requestAnimationFrame(function step(now) {
      started ??= now;
      const t = (now - started) / SLIDE_MS;
      if (t >= 1) {
        done.current();
        return;
      }
      draw(t);
      handle = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(handle);
  }, [from, surface, units, getSurfaceView, getOutputView]);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />;
}
