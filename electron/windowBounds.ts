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
/** Far beyond any desktop, and still a whole number for Electron after scaling: anything larger is damage. */
const MAX_COORDINATE = 1_000_000;

export function parseWindowState(text: string): WindowState | null {
  try {
    const raw = JSON.parse(text) as { bounds?: Partial<Bounds>; maximized?: unknown };
    const { x, y, width, height } = raw.bounds ?? {};
    // Electron takes whole numbers only and throws for others, -0 among them: adding 0 makes it 0
    const numbers = [x, y, width, height].map((n) => (typeof n === 'number' ? Math.round(n) + 0 : NaN));
    if (!numbers.every((n) => Math.abs(n) <= MAX_COORDINATE)) return null;
    const [left, top, wide, high] = numbers as [number, number, number, number];
    return { bounds: { x: left, y: top, width: wide, height: high }, maximized: raw.maximized === true };
  } catch {
    return null;
  }
}

/** How far the size read back from an unchanged window can be off after it was moved. */
const MOVED_SIZE_SLACK = 2;

/**
 * What to remember of the window. Windows keeps it in pixels, and at a scaling such as 125% neither way of the
 * conversion is exact: what is read back can be larger than what was asked for. Saving that reading would make the
 * window grow with every start, so as long as the user changed nothing, what was asked for is saved again.
 *
 * `asked` is what the window was given, `got` what it read back as right after, `current` what it reads as now. The
 * reading of an unchanged window is the same every time; only a move can change the size by a little.
 */
export function boundsToSave(current: Bounds, asked: ReturnType<typeof placeWindow>, got: Bounds): Bounds {
  const slack = current.x === got.x && current.y === got.y ? 0 : MOVED_SIZE_SLACK;
  const size = (side: 'width' | 'height') => (Math.abs(current[side] - got[side]) <= slack ? asked[side] : current[side]);
  // A centered window was not asked for a place
  const place = (axis: 'x' | 'y') => (current[axis] === got[axis] ? (asked[axis] ?? current[axis]) : current[axis]);
  return { x: place('x'), y: place('y'), width: size('width'), height: size('height') };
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
