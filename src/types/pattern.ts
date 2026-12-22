export type ColorTheme =
  | 'green'
  | 'cyan'
  | 'magenta'
  | 'red'
  | 'blue'
  | 'yellow'
  | 'orange'
  | 'white'
  | 'purple'
  | 'teal';

export interface PatternConfig {
  id: string;                // Unique identifier
  screenName: string;        // Screen name (e.g., "CENTER", "SR DOWN", "SL TOP")
  cols: number;              // Number of panels horizontally
  rows: number;              // Number of panels vertically
  panelResX: number;         // Single panel resolution W, px
  panelResY: number;         // Single panel resolution H, px
  physicalWidthMm: number;   // Physical width of a single panel, mm
  physicalHeightMm: number;  // Physical height of a single panel, mm
  colorTheme: ColorTheme;    // Pattern color theme
  removedPanels: string[];   // Panels cut out of the screen, keys "row,col" (1-based, like the labels)
  showDiagonals: boolean;    // Two corner-to-corner lines
  showCornerCircles: boolean; // Calibration circles in the four corners
  showCenterCircle: boolean; // Calibration circle inscribed in the screen
  showPanelNumbers: boolean; // "row,col" label in every panel
  showScreenName: boolean;   // Screen name in the center
  showColorBars: boolean;    // SMPTE style color bar block in the center
  showLogo: boolean;         // Watermark in the bottom-right corner
  customLogoUrl?: string;    // PNG or JPEG data URL replacing the default logo (only used when showLogo is on)
  customLogoName?: string;   // File name of the uploaded logo, shown in the form (only with customLogoUrl)
}

/** Names of the boolean per-screen element toggles, in the order they are listed in the UI. */
export const PATTERN_ELEMENT_KEYS = [
  'showDiagonals',
  'showCornerCircles',
  'showCenterCircle',
  'showPanelNumbers',
  'showScreenName',
  'showColorBars',
  'showLogo',
] as const satisfies readonly (keyof PatternConfig)[];

export type PatternElementKey = (typeof PATTERN_ELEMENT_KEYS)[number];
