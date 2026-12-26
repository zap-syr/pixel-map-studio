import { useEffect, useRef, useState, type RefObject } from 'react';
import { createLayerCanvas, drawProjectorOutput, getContext, releaseCanvas } from '../../lib/drawProjection';
import type { SurfaceMetrics } from '../../lib/projection';
import { getRasterScale, getSurfaceRasterKey } from '../../lib/projectionRaster';
import type { Units } from '../../lib/units';
import { useUnits } from '../../store/appSettingsStore';
import type { SurfaceConfig } from '../../types/surface';

/** Waits out typing, wheel zooming and the slide between the views before the heavy drawing. */
const DELAY_MS = 280;

export interface SharpOutput {
  /** The picture it shows; see getSharpKey. */
  key: string;
  /** Size of the canvas relative to the native resolution. */
  scale: number;
  canvas: HTMLCanvasElement;
}

/** Changes with everything that changes the picture of one projector. */
function getSharpKey(s: SurfaceConfig, units: Units, index: number, contentStamp: string): string {
  return `${getSurfaceRasterKey(s, units)}|${index}|${contentStamp}`;
}

/**
 * The output of one projector drawn on its own at the resolution the screen needs, up to native: the shared
 * raster of all projectors is reduced. The ref holds nothing or a live canvas, maybe of an older state, so
 * compare its key; `version` changes whenever a new one is ready.
 *
 * `need`: screen px per px of the output; 0 while nothing is shown.
 */
export function useSharpOutput(
  s: SurfaceConfig,
  metrics: SurfaceMetrics,
  index: number,
  need: number,
  contentStamp: string,
): { sharp: RefObject<SharpOutput | null>; key: string; version: number } {
  const sharp = useRef<SharpOutput | null>(null);
  const [version, setVersion] = useState(0);
  const units = useUnits();
  const key = getSharpKey(s, units, index, contentStamp);
  // The shared raster is sharp enough up to its own scale, and at native resolution as sharp as it gets
  const raster = metrics.simple ? 1 : getRasterScale(metrics);
  const scale = raster < 1 && need > raster ? Math.min(1, +need.toFixed(4)) : 0;

  const latest = useRef({ s, metrics, units });
  useEffect(() => {
    latest.current = { s, metrics, units };
  });

  useEffect(() => {
    const current = sharp.current;
    // Another picture is never shown again: its memory is given back at once
    if (current && (current.key !== key || !scale)) {
      releaseCanvas(current.canvas);
      sharp.current = null;
    }
    if (!scale || sharp.current?.scale === scale) return;
    const timer = window.setTimeout(() => {
      const { s: surface, metrics: m, units: shown } = latest.current;
      const crop = m.crops[index];
      if (!crop) return;
      const canvas = createLayerCanvas(crop.width * scale, crop.height * scale);
      drawProjectorOutput(getContext(canvas), surface, m, index, { units: shown, scale });
      if (sharp.current) releaseCanvas(sharp.current.canvas);
      sharp.current = { key, scale, canvas };
      setVersion((v) => v + 1);
    }, DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [key, scale, index]);

  useEffect(
    () => () => {
      if (sharp.current) releaseCanvas(sharp.current.canvas);
      sharp.current = null;
    },
    [],
  );

  return { sharp, key, version };
}
