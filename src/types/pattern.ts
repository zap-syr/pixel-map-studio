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
  topLeftOffset?: string;    // Offset, e.g. "TL:0,0" or "TL:1680,0"
}
