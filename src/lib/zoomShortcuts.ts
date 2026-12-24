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
 * code as a fallback. Ctrl, Cmd and Alt combinations are left alone (see getModZoomShortcut).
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

/**
 * The zoom keys of the desktop app: Ctrl (Cmd on macOS) with plus, minus, 1 (fit) and 0 (100%). In a browser they
 * are the zoom of its page and are not asked for. A digit counts by its physical key too (AZERTY types "&" there),
 * and on the numeric pad only while it types a digit: without Num Lock the key is End or Insert.
 */
export function getModZoomShortcut(e: ZoomKeyEvent, mac: boolean): ZoomShortcut | null {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.altKey) return null;
  // The typed character first: on a Swiss layout "+" is Shift+1
  if (e.key === '+') return 'in';
  if (e.key === '-' || e.key === '_') return 'out';
  if (!e.shiftKey) {
    if (e.key === '1' || e.code === 'Digit1') return 'fit';
    if (e.key === '0' || e.code === 'Digit0') return 'actual';
  }
  // "=" is the key of "+" on most layouts, with and without Shift
  if (e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') return 'in';
  if (e.code === 'Minus' || e.code === 'NumpadSubtract') return 'out';
  return null;
}
