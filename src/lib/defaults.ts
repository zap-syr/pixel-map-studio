import type { PatternConfig } from '../types/pattern';

export function createDefaultPattern(overrides: Partial<PatternConfig> = {}): PatternConfig {
  return {
    id: crypto.randomUUID(),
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
