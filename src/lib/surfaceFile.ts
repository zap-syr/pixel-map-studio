/** Validation of the surfaces of a project file. */
import type { BlendCurve, GridOrigin, ProjectorResolution, ResolutionFit, ResolutionMode, SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import {
  isObject,
  isThemeKey,
  MAX_NAME_LENGTH,
  readCustomLogo,
  readFlag,
  readNumber,
  readString,
  type IdFactory,
  type Json,
} from './fileFields';
import { renameProjector, STORED_PX_PER_M, SURFACE_LIMITS, type Range } from './projection';

const MODES: readonly ResolutionMode[] = ['simple', 'projectors'];
const FITS: readonly ResolutionFit[] = ['width', 'height', 'density'];
const RESOLUTIONS: readonly ProjectorResolution[] = ['wuxga', 'fhd', 'wqxga', 'uhd', 'custom'];
const ORIGINS: readonly GridOrigin[] = ['tl', 'tr', 'c', 'bl', 'br'];
const CURVES: readonly BlendCurve[] = ['linear', 'smooth', 'steep'];

/** Names of projectors outside the grid are dropped without a word: shrinking the grid leaves them behind. */
function readProjectorNames(value: unknown, count: number, reset: string[]): Record<number, string> {
  let names: Record<number, string> = {};
  if (value === undefined) return names;
  if (!isObject(value)) {
    reset.push('projectorNames');
    return names;
  }
  for (const [key, name] of Object.entries(value)) {
    const index = Number(key);
    if (!Number.isInteger(index) || index < 0 || index >= count) continue;
    if (typeof name === 'string') names = renameProjector(names, index, name.slice(0, MAX_NAME_LENGTH));
    else if (!reset.includes('projectorNames')) reset.push('projectorNames');
  }
  return names;
}

/** Validates one surface; fields that are missing or out of range fall back to defaults. */
function sanitizeSurface(raw: Json, usedIds: Set<string>, newId: IdFactory, warnings: string[]): SurfaceConfig {
  const base = createDefaultSurface({ id: newId() });
  const reset: string[] = [];

  const num = (key: keyof SurfaceConfig, { min, max }: Range, fallback: number, integer = false): number => {
    const v = readNumber(raw[key], min, max, integer);
    if (v === null) reset.push(key);
    return v ?? fallback;
  };
  const option = <T extends string>(key: keyof SurfaceConfig, allowed: readonly T[], fallback: T): T => {
    const v = allowed.find((a) => a === raw[key]);
    if (v === undefined) reset.push(key);
    return v ?? fallback;
  };
  const flag = (key: keyof SurfaceConfig & string, fallback: boolean): boolean => readFlag(raw, key, fallback, reset);

  const across = num('across', SURFACE_LIMITS.across, base.across, true);
  const down = num('down', SURFACE_LIMITS.down, base.down, true);
  const surface: SurfaceConfig = {
    id: typeof raw.id === 'string' && raw.id !== '' && !usedIds.has(raw.id) ? raw.id : base.id,
    name: readString(raw.name, base.name),
    widthM: num('widthM', SURFACE_LIMITS.sizeM, base.widthM),
    heightM: num('heightM', SURFACE_LIMITS.sizeM, base.heightM),
    mode: option('mode', MODES, base.mode),
    fit: option('fit', FITS, base.fit),
    pxPerM: num('pxPerM', STORED_PX_PER_M, base.pxPerM),
    across,
    down,
    projectorRes: option('projectorRes', RESOLUTIONS, base.projectorRes),
    customW: num('customW', SURFACE_LIMITS.customPx, base.customW, true),
    customH: num('customH', SURFACE_LIMITS.customPx, base.customH, true),
    autoOverlap: flag('autoOverlap', base.autoOverlap),
    overlap: num('overlap', SURFACE_LIMITS.overlap, base.overlap),
    gridChosen: flag('gridChosen', base.gridChosen),
    cellM: num('cellM', SURFACE_LIMITS.cellM, base.cellM),
    origin: option('origin', ORIGINS, base.origin),
    colorTheme: base.colorTheme,
    projectorColors: flag('projectorColors', base.projectorColors),
    showCheckerboard: flag('showCheckerboard', base.showCheckerboard),
    showVerticalLines: flag('showVerticalLines', base.showVerticalLines),
    showHorizontalLines: flag('showHorizontalLines', base.showHorizontalLines),
    showMeterScale: flag('showMeterScale', base.showMeterScale),
    showCenterCross: flag('showCenterCross', base.showCenterCross),
    showSurfaceName: flag('showSurfaceName', base.showSurfaceName),
    showSizeInfo: flag('showSizeInfo', base.showSizeInfo),
    showCenterCircle: flag('showCenterCircle', base.showCenterCircle),
    showDiagonals: flag('showDiagonals', base.showDiagonals),
    showColorBars: flag('showColorBars', base.showColorBars),
    showLogo: flag('showLogo', base.showLogo),
    showOverlapZones: flag('showOverlapZones', base.showOverlapZones),
    showProjectorIds: flag('showProjectorIds', base.showProjectorIds),
    ...readCustomLogo(raw, reset),
    blendRamps: flag('blendRamps', base.blendRamps),
    blendCurve: option('blendCurve', CURVES, base.blendCurve),
    gamma: num('gamma', SURFACE_LIMITS.gamma, base.gamma),
    throwRatio: num('throwRatio', SURFACE_LIMITS.throwRatio, base.throwRatio),
    projectorNames: readProjectorNames(raw.projectorNames, across * down, reset),
  };
  if (isThemeKey(raw.colorTheme)) surface.colorTheme = raw.colorTheme;
  else reset.push('colorTheme');

  if (reset.length > 0) warnings.push(`Surface "${surface.name}": invalid ${reset.join(', ')} reset to default.`);
  usedIds.add(surface.id);
  return surface;
}

/** The surfaces of a file; files saved before surfaces existed give an empty list without a warning. */
export function sanitizeSurfaces(value: unknown, newId: IdFactory, warnings: string[]): SurfaceConfig[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    warnings.push('The list of surfaces is invalid and was ignored.');
    return [];
  }
  const usedIds = new Set<string>();
  const surfaces: SurfaceConfig[] = [];
  for (const raw of value) {
    if (isObject(raw)) surfaces.push(sanitizeSurface(raw, usedIds, newId, warnings));
    else warnings.push('A surface entry is not an object and was skipped.');
  }
  return surfaces;
}
