/**
 * Colors of the cabling stage, which is drawn on a <canvas>. The stage follows the design tokens of index.css;
 * the chain colors are those of the boards, apart from amber and red, which mean a load.
 */
export const CHAIN_COLORS = [
  '#60a5fa', '#2dd4bf', '#c084fc', '#f472b6', '#a3e635', '#e5e7eb', '#d6a56f', '#22d3ee', '#818cf8', '#94a3b8',
] as const;

export const getChainColor = (index: number) => CHAIN_COLORS[index % CHAIN_COLORS.length]!;

export interface CablingColors {
  background: string;
  panel: string;
  panelLine: string;
  screenLine: string;
  hole: string;
  holeStripe: string;
  label: string;
  text: string;        // On a box of an end of a chain
  darkText: string;    // On a filled label of a chain color
  box: string;
  accent: string;
  warning: string;
  danger: string;
}

/** Mirror of the dark palette in index.css. */
export const FALLBACK_CABLING_COLORS: CablingColors = {
  background: '#0d0d0f',
  panel: '#1f1f24',
  panelLine: '#4a4a55',
  screenLine: '#6b6b78',
  hole: '#0d0d0f',
  holeStripe: '#4a4a55',
  label: '#a0a0ab',
  text: '#f2f2f4',
  darkText: '#0d0d0f',
  box: '#17171a',
  accent: '#6ea8ff',
  warning: '#fbbf24',
  danger: '#f87171',
};

const PROPERTY: Record<keyof CablingColors, string> = {
  background: '--bg-app',
  panel: '--bg-field',
  panelLine: '--border-field',
  screenLine: '--border-control',
  hole: '--bg-app',
  holeStripe: '--border-field',
  label: '--text-2',
  text: '--text-1',
  darkText: '--bg-app',
  box: '--bg-panel',
  accent: '--accent-text',
  warning: '--warning',
  danger: '--danger',
};

/** Reads every color through `read` (a custom property name to its value); blank values fall back. */
export function readCablingColors(read: (property: string) => string): CablingColors {
  const colors = { ...FALLBACK_CABLING_COLORS };
  for (const key of Object.keys(PROPERTY) as (keyof CablingColors)[]) {
    const value = read(PROPERTY[key]).trim();
    if (value !== '') colors[key] = value;
  }
  return colors;
}

export function readDocumentCablingColors(root: HTMLElement = document.documentElement): CablingColors {
  const style = getComputedStyle(root);
  return readCablingColors((property) => style.getPropertyValue(property));
}
