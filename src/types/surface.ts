import type { ColorTheme } from './pattern';

/** Projectors split the surface into blended outputs; without them it is one picture. */
export type ResolutionMode = 'simple' | 'projectors';
/** What stays when the size in meters changes: the pixels of one side, or the pixels per meter. */
export type ResolutionFit = 'width' | 'height' | 'density';
export type ProjectorResolution = 'wuxga' | 'fhd' | 'wqxga' | 'uhd' | 'custom';
/** Where the grid starts and the meters are counted from. */
export type GridOrigin = 'tl' | 'tr' | 'c' | 'bl' | 'br';
export type BlendCurve = 'linear' | 'smooth' | 'steep';

/**
 * A projection surface. It keeps the settings of both modes, so switching back and forth loses nothing.
 */
export interface SurfaceConfig {
  id: string;
  name: string;
  widthM: number;
  heightM: number;
  mode: ResolutionMode;
  /** Also applies while projectors are shown, for the simple resolution to return to. */
  fit: ResolutionFit;
  /**
   * The only stored value of the simple resolution, unrounded. A fixed side is derived as round(pxPerM * side),
   * so switching the fit never changes the resolution.
   */
  pxPerM: number;
  /** Projectors horizontally and vertically; all of them are identical. */
  across: number;
  down: number;
  projectorRes: ProjectorResolution;
  /** Projector resolution while `projectorRes` is 'custom'. */
  customW: number;
  customH: number;
  autoOverlap: boolean;
  /** Manual overlap, share of the projector image (0 to 0.5), the same for both directions. */
  overlap: number;
  /** The grid was chosen; until then the first switch to projectors suggests one. */
  gridChosen: boolean;
  /** Side of one grid square, m. */
  cellM: number;
  origin: GridOrigin;
  /** The color of the pattern; kept while every projector has its own color. */
  colorTheme: ColorTheme;
  /** Each projector gets its own color (only visible with projectors). */
  projectorColors: boolean;
  showCheckerboard: boolean;
  showVerticalLines: boolean;
  showHorizontalLines: boolean;
  showMeterScale: boolean;
  showCenterCross: boolean;
  showSurfaceName: boolean;
  showSizeInfo: boolean;
  showCenterCircle: boolean;
  showDiagonals: boolean;
  showColorBars: boolean;
  showLogo: boolean;
  showOverlapZones: boolean;
  showProjectorIds: boolean;
  customLogoUrl?: string;
  customLogoName?: string;
  blendRamps: boolean;
  blendCurve: BlendCurve;
  gamma: number;
  /** Distance to the wall divided by the image width. */
  throwRatio: number;
  /** Custom names by projector index (row by row, from 0); default names are not stored. */
  projectorNames: Record<number, string>;
}

/** Names of the boolean per-surface element toggles, in the order they are listed in the UI. */
export const SURFACE_ELEMENT_KEYS = [
  'showCheckerboard',
  'showMeterScale',
  'showVerticalLines',
  'showCenterCross',
  'showHorizontalLines',
  'showSurfaceName',
  'showSizeInfo',
  'showCenterCircle',
  'showDiagonals',
  'showColorBars',
  'showLogo',
  'showOverlapZones',
  'showProjectorIds',
] as const satisfies readonly (keyof SurfaceConfig)[];

export type SurfaceElementKey = (typeof SURFACE_ELEMENT_KEYS)[number];
