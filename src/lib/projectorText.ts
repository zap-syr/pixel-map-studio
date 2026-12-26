// Texts of the Projectors view (pure, so they are tested).
import type { ProjectorCrop, SurfaceMetrics } from './projection';
import { formatCount } from './names';
import { formatMetersShort, formatMmPerPx } from './surfaceText';
import { formatSize, type Units } from './units';

/** Facts of the status bar: what one projector gets, and the size of one pixel on the wall. */
export function getProjectorStatus(metrics: SurfaceMetrics): string[] {
  if (metrics.simple) return ['No outputs'];
  const output = metrics.crops[0] ?? metrics;
  return [`${output.width} x ${output.height} px per projector`, formatMmPerPx(metrics.mPerPx)];
}

/** The px of each direction of one output that overlaps a neighbor, with the sides unless `short`. */
export function getSeamParts(metrics: SurfaceMetrics, crop: ProjectorCrop, short = false): string[] {
  const parts: string[] = [];
  const sides = (px: number, before: boolean, after: boolean, first: string, second: string) => {
    if (px && (before || after)) {
      const where = short ? '' : ` ${before && after ? `${first} and ${second}` : before ? first : second}`;
      parts.push(`${px} px${where}`);
    }
  };
  sides(metrics.overlapX, crop.col > 0, crop.col < metrics.across - 1, 'left', 'right');
  sides(metrics.overlapY, crop.row > 0, crop.row < metrics.down - 1, 'top', 'bottom');
  return parts;
}

/**
 * Which edges of one output overlap a neighbor, written next to its name. `short` leaves the sides out, for
 * narrow outputs.
 */
export function describeSeam(metrics: SurfaceMetrics, crop: ProjectorCrop, ramps: boolean, short = false): string {
  const parts = getSeamParts(metrics, crop, short);
  return parts.length > 0 ? `${ramps ? 'Blend' : 'Overlap'} ${parts.join(', ')}` : 'No blend';
}

/** Size of the image of one projector on the wall. */
export function describeImageSize(metrics: SurfaceMetrics, units: Units): string {
  if (metrics.simple) return '-';
  return formatSize(metrics.outputWidthM, metrics.outputHeightM, units, formatMetersShort);
}

/** Accessible name of the stage picture. */
export function describeOutputs(surfaceName: string, metrics: SurfaceMetrics): string {
  return `Outputs of the ${formatCount(metrics.count, 'projector')} of ${surfaceName}`;
}

/** The text, or as much of its start as fits `maxWidth` with three points; empty when not even those fit. */
export function ellipsize(text: string, maxWidth: number, measure: (text: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  // By code points, so a pair of surrogates is never split
  const letters = Array.from(text);
  const cut = (count: number) => `${letters.slice(0, count).join('').trimEnd()}...`;
  const count = longestFit(letters.length - 1, (n) => measure(cut(n)) <= maxWidth);
  return count > 0 || measure(cut(0)) <= maxWidth ? cut(count) : '';
}

/**
 * The largest count from 1 to `max` that fits, 0 when not even one does. Longer never fits where shorter does
 * not; the measuring stays near the answer, so very long texts stay fast.
 */
export function longestFit(max: number, fits: (count: number) => boolean): number {
  let low = 0;
  let high = 1;
  while (high <= max && fits(high)) {
    low = high;
    high *= 2;
  }
  high = Math.min(high, max + 1);
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/** A name that fits into the small figures of the sidebar. */
export function shortName(name: string): string {
  return name.length > 9 ? `${name.slice(0, 8)}..` : name;
}
