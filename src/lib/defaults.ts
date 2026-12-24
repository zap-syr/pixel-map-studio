import type { PatternConfig } from '../types/pattern';
import type { SurfaceConfig } from '../types/surface';
import { randomId } from './id';
import { DEFAULT_OVERLAP } from './projection';

/** A clean metric grid, 10 x 4 m at a height of 1080 px; the calibration extras are one click away. */
export function createDefaultSurface(overrides: Partial<SurfaceConfig> = {}): SurfaceConfig {
  return {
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
    ...overrides,
  };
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
