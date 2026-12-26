import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { randomId } from './id';
import { DEFAULT_OVERLAP } from './projection';
import { DEFAULT_UNITS, M_PER_FOOT, trimConversion, type Units } from './units';

/** Round numbers in feet: 30' x 12' with a 3' cell. */
const IMPERIAL_SURFACE = {
  widthM: trimConversion(30 * M_PER_FOOT),
  heightM: trimConversion(12 * M_PER_FOOT),
  pxPerM: 1080 / trimConversion(12 * M_PER_FOOT),
  cellM: trimConversion(3 * M_PER_FOOT),
} as const;

/**
 * A clean grid, 10 x 4 m (30' x 12' in feet) at a height of 1080 px; the calibration extras are one click away.
 * `units` only picks the starting numbers, a surface itself is always metric.
 */
export function createDefaultSurface(
  overrides: Partial<SurfaceConfig> = {},
  units: Units = DEFAULT_UNITS,
): SurfaceConfig {
  const base: SurfaceConfig = {
    id: randomId(),
    name: 'SURFACE 1',
    widthM: 10,
    heightM: 4,
    mode: 'simple',
    fit: 'height',
    pxPerM: 1080 / 4,
    across: 3,
    down: 1,
    projectorRes: 'wuxga',
    customW: 1920,
    customH: 1200,
    autoOverlap: true,
    overlap: DEFAULT_OVERLAP,
    gridChosen: false,
    cellM: 1,
    origin: 'c',
    colorTheme: 'blue',
    projectorColors: true,
    showCheckerboard: true,
    showVerticalLines: true,
    showHorizontalLines: true,
    showMeterScale: true,
    showCenterCross: true,
    showSurfaceName: true,
    showSizeInfo: true,
    showCenterCircle: false,
    showDiagonals: false,
    showColorBars: false,
    showLogo: false,
    showOverlapZones: true,
    showProjectorIds: true,
    blendRamps: true,
    blendCurve: 'smooth',
    gamma: 2.2,
    throwRatio: 1.2,
    projectorNames: {},
  };
  return { ...base, ...(units === 'imperial' && IMPERIAL_SURFACE), ...overrides };
}

export function createDefaultPattern(overrides: Partial<PatternConfig> = {}): PatternConfig {
  return {
    id: randomId(),
    screenName: 'CENTER',
    cols: 20,
    rows: 10,
    panelResX: 192,
    panelResY: 192,
    physicalWidthMm: 500,
    physicalHeightMm: 500,
    colorTheme: 'green',
    removedPanels: [],
    showDiagonals: true,
    showCornerCircles: true,
    showCenterCircle: true,
    showPanelNumbers: true,
    showScreenName: true,
    showColorBars: true,
    showLogo: true,
    ...overrides,
  };
}
