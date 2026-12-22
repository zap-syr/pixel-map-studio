import type { ColorTheme } from '../types/pattern';

export interface ThemeColors {
  label: string;
  /** Main bright checkerboard color */
  main: string;
}

export const THEMES: Record<ColorTheme, ThemeColors> = {
  green: { label: 'Green', main: '#00c853' },
  cyan: { label: 'Cyan', main: '#00bcd4' },
  magenta: { label: 'Magenta', main: '#d500f9' },
  red: { label: 'Red', main: '#e53935' },
  blue: { label: 'Blue', main: '#2962ff' },
  yellow: { label: 'Yellow', main: '#fdd835' },
  orange: { label: 'Orange', main: '#ff6d00' },
  white: { label: 'White', main: '#e0e0e0' },
  purple: { label: 'Purple', main: '#7c4dff' },
  teal: { label: 'Teal', main: '#00897b' },
};

export const THEME_KEYS = Object.keys(THEMES) as ColorTheme[];

/** A color between the theme color and white, so thin lines stay readable on the dark stage. */
export function lighten(hex: string, share: number): string {
  const channel = (at: number) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - share) + 255 * share);
  return `rgb(${channel(1)}, ${channel(3)}, ${channel(5)})`;
}

/** Dark checkerboard cell */
export const DARK_CELL_COLOR = '#222222';
/** Color of diagonals and calibration circles */
export const CROSSHAIR_COLOR = '#7fdbff';
/** Screen name color */
export const SCREEN_NAME_COLOR = '#ffd700';
