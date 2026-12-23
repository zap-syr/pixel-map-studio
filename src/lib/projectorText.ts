// Texts of the Projectors view (pure, so they are tested).
import type { ProjectorCrop, SurfaceMetrics } from './projection';
import { formatCount } from './names';
import { formatMetersShort, formatMmPerPx } from './surfaceText';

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
export function describeImageSize(metrics: SurfaceMetrics): string {
  if (metrics.simple) return '-';
  return `${formatMetersShort(metrics.outputWidthM)} x ${formatMetersShort(metrics.outputHeightM)} m`;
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
  while (letters.length > 0) {
    letters.pop();
    const cut = `${letters.join('').trimEnd()}...`;
    if (measure(cut) <= maxWidth) return cut;
  }
  return '';
}

/** A name that fits into the small figures of the sidebar. */
export function shortName(name: string): string {
  return name.length > 9 ? `${name.slice(0, 8)}..` : name;
}
