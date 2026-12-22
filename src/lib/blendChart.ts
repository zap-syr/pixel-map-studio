/**
 * The blend chart: light on the wall and level in the PNG across the overlap of two neighboring projectors.
 * Coordinates are those of its SVG view box.
 */
import type { BlendCurve } from '../types/surface';
import { blendRamp, type SurfaceMetrics } from './projection';

export const CHART = { width: 300, height: 122, left: 36, right: 296, top: 12, bottom: 100, zoneStart: 116, zoneEnd: 216 };

/** Height of a share of light; the chart goes up to twice the light. */
export function chartY(share: number): number {
  return CHART.bottom - ((CHART.bottom - CHART.top) * share) / 2;
}

/** The seam shown: between the chosen projector and its next neighbor, the previous one at the end. */
export function getSeam(metrics: SurfaceMetrics, index: number): [number, number] | null {
  const crop = metrics.crops[index];
  if (!crop) return null;
  const { across, down } = metrics;
  if (across > 1) {
    const first = crop.col < across - 1 ? index : index - 1;
    return [first, first + 1];
  }
  if (down > 1) {
    const first = crop.row < down - 1 ? index : index - across;
    return [first, first + across];
  }
  return null;
}

const STEPS = 32;

/**
 * SVG path of one of the two projectors: full up to the overlap, then its ramp. `power` is 1 for the light on
 * the wall and 1 / gamma for the level in the PNG. Without ramps it stays full across the overlap.
 */
export function getRampPath(fadeIn: boolean, ramps: boolean, curve: BlendCurve, power: number): string {
  const { left, right, zoneStart, zoneEnd } = CHART;
  const points = Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    const share = ramps ? blendRamp(curve, fadeIn ? t : 1 - t) ** power : 1;
    return `${+(zoneStart + (zoneEnd - zoneStart) * t).toFixed(1)} ${+chartY(share).toFixed(1)}`;
  }).join(' L');
  return fadeIn
    ? `M${zoneStart} ${chartY(0)} L${points} L${right} ${chartY(1)}`
    : `M${left} ${chartY(1)} L${points} L${zoneEnd} ${chartY(0)}`;
}

/** Shares of light of both projectors, in percent, at a horizontal position; null outside the overlap. */
export function probeChart(x: number, ramps: boolean, curve: BlendCurve): { first: number; second: number } | null {
  const { zoneStart, zoneEnd } = CHART;
  if (x < zoneStart || x > zoneEnd) return null;
  if (!ramps) return { first: 100, second: 100 };
  const second = Math.round(blendRamp(curve, (x - zoneStart) / (zoneEnd - zoneStart)) * 100);
  return { first: 100 - second, second };
}
