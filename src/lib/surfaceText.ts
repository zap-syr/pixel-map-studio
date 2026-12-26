// Texts of the Surfaces view, built from the projection math (pure, so they are tested).
import type { SurfaceConfig } from '../types/surface';
import { formatCount } from './names';
import type { SurfaceMetrics, SurfaceNotice } from './projection';
import { formatDecimal } from './projectionLayout';
import { formatLength, type Units } from './units';

/** Length in meters; below 10 cm a third decimal keeps small surfaces readable. */
export function formatMetersShort(value: number): string {
  return String(+value.toFixed(value < 0.1 ? 3 : 2));
}

/** Short text of a status bar chip and the explanation in its tooltip. */
export function describeSurfaceNotice(
  notice: SurfaceNotice,
  units: Units,
): { id: string; text: string; details: string } {
  const common = '10 to 25% is common.';
  const chip = (text: string, details: string) => ({ id: notice.code, text, details });
  switch (notice.code) {
    case 'tooLarge':
      return chip(
        'Too large to export',
        `One side of the image is longer than ${notice.maxSide} px, the limit for a PNG of the whole surface. ` +
          (notice.outputsExportable ? 'The outputs of the projectors can still be exported.' : 'Use a lower resolution.'),
      );
    case 'cellTooSmall':
      return chip(
        'Grid cell too small',
        `A cell of ${formatLength(notice.cellM, units)} is only ${formatDecimal(notice.cellPx)} px here, so the pattern shows ${formatLength(notice.drawnStepM, units)} instead.`,
      );
    case 'noAutoOverlap': {
      const advice = {
        addAcross: 'Add a projector across',
        fewerAcrossOrAddRow: 'Use fewer projectors across or add a row',
        addRow: 'Add a row of projectors',
      }[notice.hint];
      return chip(
        'Auto overlap not possible',
        `${notice.across} x ${notice.down} projectors do not match the shape of this surface at any overlap from 5 to 50%, so ` +
          `${formatDecimal(notice.overlap * 100)}% is used. ${advice}, change the resolution, or accept the spill.`,
      );
    }
    case 'spill':
      return chip(
        notice.axis === 'x' ? 'Spill left and right' : 'Spill above and below',
        `The image is larger than the surface, so ${formatLength(notice.spillM, units, formatMetersShort)} of light falls outside it on each side. ` +
          'Mask it in the media server or with the lens shutters.',
      );
    case 'overlapNarrow':
      return chip(
        notice.overlap === 0 ? 'No overlap' : 'Overlap too narrow',
        `Below about 8% an overlap is hard to hide: every small shift of a projector shows. ${common}`,
      );
    case 'overlapWide':
      return chip(
        'Overlap too wide',
        `Above about 40% most of the image comes from two projectors, which costs brightness and resolution. ${common}`,
      );
    case 'rampsOff':
      return chip(
        'Blend ramps off',
        'Light adds up: the overlap is about twice as bright as the rest. Switch the ramps on in the Projectors view, unless the media server or the projectors blend.',
      );
  }
}

/** Size of one pixel on the wall in mm, the number only. */
export function formatPixelMm(mPerPx: number): string {
  return String(+(mPerPx * 1000).toFixed(mPerPx < 0.001 ? 3 : 2));
}

/** Size of one pixel on the wall. */
export function formatMmPerPx(mPerPx: number): string {
  return `${formatPixelMm(mPerPx)} mm per px`;
}

/** Facts of the status bar: resolution of the whole image, size of one pixel, number of projectors. */
export function getSurfaceStatus(metrics: SurfaceMetrics): string[] {
  const facts = [`${metrics.width} x ${metrics.height} px`, formatMmPerPx(metrics.mPerPx)];
  return metrics.simple ? facts : [...facts, formatCount(metrics.count, 'projector')];
}

/** State of the automatic overlap, shown in the pill next to "Overlap". */
export function describeAutoOverlap(fit: SurfaceMetrics['autoFit']): string {
  return {
    single: 'Not used with one projector',
    exact: 'Auto - fits the surface',
    any: 'Auto - any overlap fits',
    none: 'Auto - no exact fit',
  }[fit];
}

/** Accessible name of the stage picture. */
export function describeStage(s: SurfaceConfig, metrics: SurfaceMetrics): string {
  const split = metrics.simple ? '' : ` with ${formatCount(metrics.count, 'projector')}`;
  return `${s.name}${split}, whole image ${metrics.width} by ${metrics.height} pixels`;
}
