// Conversions between the fields of the surface form and the stored settings (pure).
import type { ColorTheme } from '../types/pattern';
import type { ResolutionFit, SurfaceConfig } from '../types/surface';
import { SURFACE_LIMITS, type SurfaceMetrics } from './projection';

export type ResolutionChoice = ResolutionFit | 'projectors';
export type ColorChoice = ColorTheme | 'projector';

export function getResolutionChoice(s: SurfaceConfig): ResolutionChoice {
  return s.mode === 'projectors' ? 'projectors' : s.fit;
}

/** The pixel field of the overlap follows the direction that has seams: across, or down for a single column. */
export function getOverlapBase(metrics: SurfaceMetrics): number {
  const output = metrics.crops[0] ?? metrics;
  return metrics.across > 1 || metrics.down === 1 ? output.width : output.height;
}

/** A typed overlap (share of the projector image) is a manual one from now on. */
export function manualOverlapPatch(share: number): Partial<SurfaceConfig> {
  const { min, max } = SURFACE_LIMITS.overlap;
  return { overlap: Math.min(max, Math.max(min, share)), autoOverlap: false };
}

/** The stored values of some settings, as a patch that puts them back. */
export function pickFields<K extends keyof SurfaceConfig>(s: SurfaceConfig, keys: Iterable<K>): Partial<SurfaceConfig> {
  return Object.fromEntries(Array.from(keys, (key) => [key, s[key]]));
}

/** What the color list shows: own colors of the projectors only mean something with projectors. */
export function getColorChoice(s: SurfaceConfig): ColorChoice {
  return s.mode === 'projectors' && s.projectorColors ? 'projector' : s.colorTheme;
}

/** A plain color picked without projectors is also used with them, unless they have their own colors. */
export function colorPatch(s: SurfaceConfig, choice: ColorChoice): Partial<SurfaceConfig> {
  if (choice === 'projector') return { projectorColors: true };
  return s.mode === 'projectors' ? { colorTheme: choice, projectorColors: false } : { colorTheme: choice };
}
