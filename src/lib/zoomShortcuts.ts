/** Zoom keyboard shortcuts of the viewports (pure, so they can be tested without a DOM). */

export type ZoomShortcut = 'in' | 'out' | 'fit' | 'actual';

export interface ZoomKeyEvent {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * Shift+1 fits the content, Shift+0 shows 100%, "+" zooms in and "-" zooms out. The digits are matched by the
 * physical key (`code`), because Shift+1 types "!" on one layout and something else on another. Plus and minus
 * are matched by the typed character too (on QWERTZ and AZERTY "+" and "-" sit on other physical keys), and by
 * code as a fallback. Ctrl, Cmd and Alt combinations are left alone (Ctrl and "+" is the browser zoom).
 */
export function getZoomShortcut(e: ZoomKeyEvent): ZoomShortcut | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  if (e.shiftKey) {
    if (e.code === 'Digit1') return 'fit';
    if (e.code === 'Digit0') return 'actual';
  }
  if (e.key === '+') return 'in';
  if (e.key === '-' || e.key === '_') return 'out';
  if (e.shiftKey) {
    // "+" is Shift+"=" on most layouts
    return e.code === 'Equal' ? 'in' : null;
  }
  if (e.code === 'Equal' || e.code === 'NumpadAdd') return 'in';
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') return 'out';
  return null;
}
