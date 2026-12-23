/** Where the window goes at startup: the remembered place, as far as the displays still allow it. */

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowState {
  bounds: Bounds;
  maximized: boolean;
}

export const MIN_WINDOW = { width: 1024, height: 640 } as const;
export const DEFAULT_WINDOW = { width: 1440, height: 900 } as const;
/** So much of the title bar must be on a display to grab the window by it. */
const GRAB_WIDTH = 200;
const GRAB_HEIGHT = 32;

export function parseWindowState(text: string): WindowState | null {
  try {
    const raw = JSON.parse(text) as { bounds?: Partial<Bounds>; maximized?: unknown };
    const { x, y, width, height } = raw.bounds ?? {};
    if (![x, y, width, height].every((n) => Number.isFinite(n))) return null;
    return { bounds: { x, y, width, height } as Bounds, maximized: raw.maximized === true };
  } catch {
    return null;
  }
}

const overlap = (aStart: number, aSize: number, bStart: number, bSize: number) =>
  Math.min(aStart + aSize, bStart + bSize) - Math.max(aStart, bStart);

/**
 * The size fits the largest sensible value on the display the window was on. The position is left out (the
 * window is then centered) when the title bar would not be reachable on any display.
 */
export function placeWindow(
  saved: Bounds | undefined,
  workAreas: readonly Bounds[],
): { width: number; height: number; x?: number; y?: number } {
  const home =
    saved &&
    workAreas.find(
      (area) =>
        overlap(saved.x, saved.width, area.x, area.width) >= GRAB_WIDTH &&
        saved.y >= area.y - 8 &&
        saved.y <= area.y + area.height - GRAB_HEIGHT,
    );
  const area = home ?? workAreas[0];
  const fit = (wanted: number, min: number, available: number | undefined) =>
    Math.max(min, Math.min(wanted, available ?? wanted));
  const size = {
    width: fit(saved?.width ?? DEFAULT_WINDOW.width, MIN_WINDOW.width, area?.width),
    height: fit(saved?.height ?? DEFAULT_WINDOW.height, MIN_WINDOW.height, area?.height),
  };
  return home && saved ? { ...size, x: saved.x, y: saved.y } : size;
}
