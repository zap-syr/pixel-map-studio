import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { STAGE_FONT } from '../../lib/drawStageOverlay';
import type { Size } from '../../types/canvas';
import type { SurfaceConfig } from '../../types/surface';

/**
 * Paints the latest scene at most once per frame, whenever the surface or `redraw` changes. The paint runs
 * after the frame has been shown, so a typed character appears before a heavy picture is drawn, and states that
 * came in meanwhile are skipped. The first picture is painted at once, so a view never shows an empty stage.
 */
export function useStagePainter<Scene extends { size: Size }>(
  canvasRef: RefObject<HTMLCanvasElement | null>,
  scene: Scene,
  paint: (canvas: HTMLCanvasElement, scene: Scene) => void,
  surface: SurfaceConfig,
  redraw: string,
): void {
  const latest = useRef({ scene, paint });
  const frame = useRef(0);
  const timer = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    latest.current = { scene, paint };
  });

  const painted = useRef(false);
  useLayoutEffect(() => {
    if (painted.current || !canvasRef.current || !(scene.size.width > 0)) return;
    painted.current = true;
    paint(canvasRef.current, scene);
  });

  useEffect(() => {
    if (pending.current) return;
    pending.current = true;
    frame.current = requestAnimationFrame(() => {
      timer.current = window.setTimeout(() => {
        pending.current = false;
        const { scene: next, paint: draw } = latest.current;
        if (canvasRef.current) draw(canvasRef.current, next);
      });
    });
  }, [canvasRef, surface, redraw]);

  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(timer.current);
      pending.current = false;
    },
    [],
  );
}

/** Sizes the canvas to the stage, clears it and returns a context that draws in CSS px. */
export function prepareCanvas(
  canvas: HTMLCanvasElement,
  size: { width: number; height: number },
): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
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
  return ctx;
}

/** Redraws once the interface font of the overlay has loaded. */
export function useFontsLoaded(): boolean {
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
