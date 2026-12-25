/**
 * Wheel events of a viewport: a mouse wheel zooms, two fingers on a touchpad pan, a pinch zooms. The DOM does not
 * say which device sent an event, so it is told from its numbers, once per gesture.
 *
 * What the numbers are (Chromium sources; Firefox and Safari agree where it matters):
 * - `wheelDelta` counts the ticks of a mouse wheel, 120 per notch, whatever its `deltaY` is (100 px on Windows,
 *   accelerated steps of 4.000244140625 px on macOS). On macOS it is 0 while a driver turns by less than a tick.
 * - A precision touchpad on Windows has `wheelDelta` = `deltaY`, a trackpad on macOS three times `deltaY`. A mouse
 *   has neither ratio.
 * - On Linux `wheelDelta` = `deltaY` for both, and a notch of a mouse is 120.
 * - A pinch is a wheel event with `ctrlKey`, `deltaY` = -100 * ln(scale) and a `wheelDelta` of one notch.
 */
import type { ScrollMode } from './appSettings';
import { clampScale, type ViewGesture } from './viewZoom';

/** Zoom of one notch of a mouse wheel; the buttons and keys step further. */
const WHEEL_STEP = 1.1;
/** `wheelDelta` of one notch, and on Linux its `deltaY` too. */
const NOTCH = 120;
/** The smallest `deltaY` of a mouse wheel on macOS; faster turns are multiples of it. */
const MAC_WHEEL_UNIT = 4.000244140625;
/**
 * A mouse on macOS zooms one step in this time at most: a high resolution wheel reports many times per notch, and
 * nothing in its events says so. Short enough to keep the notches of a ratchet wheel up to about 30 per second.
 */
const MAC_STEP_MS = 30;
/** A pause this long ends a gesture. A touchpad reports every frame, its inertia included. */
const GESTURE_GAP_MS = 250;
/** One event of a pinch moves less than this; a notch of a mouse wheel with Ctrl moves more. */
const PINCH_MAX_DELTA = 50;
/** Lines per notch that Windows can be set to and are recognized: `wheelDelta` is 3.6 / lines times `deltaY`. */
const MAX_LINES = 10;
/** Pixels of a line, for the browsers that scroll in lines. */
const LINE_PX = 16;
/** Pixels of a "page", where Windows scrolls a screen per notch: part of a view stays in sight. */
const PAGE_PX = 400;

/** The systems whose wheel events differ. */
export type WheelPlatform = 'mac' | 'linux' | 'windows';

/** The fields of a WheelEvent that are read. */
export interface WheelInput {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  /** Deprecated and missing in the DOM types of some setups, but it is what tells the devices apart. */
  wheelDeltaX?: number;
  wheelDeltaY?: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  timeStamp: number;
}

type Device = 'mouse' | 'touchpad';

/**
 * How much an event says: 0 is a guess, which leaves a gesture as it is; 1 also ends a gesture of the other device
 * that was only guessed; 2 is what this device alone sends, and ends any.
 */
type Weight = 0 | 1 | 2;

interface Reading {
  device: Device;
  weight: Weight;
}

const isMacWheelUnit = (delta: number): boolean => {
  const units = Math.abs(delta) / MAC_WHEEL_UNIT;
  return units >= 0.99 && Math.abs(units - Math.round(units)) < 1e-6;
};

/** `wheelDelta` is `ratio` times `delta`, give or take its rounding to a whole number. */
const hasRatio = (wheel: number, delta: number, ratio: number): boolean =>
  Math.abs(Math.abs(wheel) - ratio * Math.abs(delta)) <= 1.01;

/** The numbers of a turned wheel, which a pinch does not have. */
const isWheelTurn = (delta: number, wheel: number): boolean =>
  isMacWheelUnit(delta) || Array.from({ length: MAX_LINES }, (_, i) => 3.6 / (i + 1)).some((r) => hasRatio(wheel, delta, r));

/** `wheel` is not 0: an event without it says nothing about its device. */
function readDevice(mode: number, x: number, y: number, wheel: number, platform: WheelPlatform): Reading {
  // Only Firefox scrolls in lines, and only for a mouse
  if (mode !== 0) return { device: 'mouse', weight: 2 };
  // A wheel turns around one axis
  if (x !== 0 && y !== 0) return { device: 'touchpad', weight: 2 };
  const delta = Math.abs(y || x);
  if (isMacWheelUnit(delta)) return { device: 'mouse', weight: 2 };
  const ticks = Math.abs(wheel);
  // On Linux a notch looks like two fingers that moved exactly 120 px
  if (platform === 'linux' && delta % NOTCH === 0) return { device: 'mouse', weight: 0 };
  // Windows and Linux: equal, rounded down
  if (ticks <= delta + 0.01 && delta - ticks <= 1) {
    return { device: 'touchpad', weight: platform === 'linux' ? 1 : 0 };
  }
  if (hasRatio(wheel, delta, 3)) {
    // 40 px of a trackpad are also exactly one line of a mouse; other numbers are a trackpad's, unless the page is
    // zoomed, so they do not override a sure mouse
    return ticks % NOTCH === 0
      ? { device: 'mouse', weight: 0 }
      : { device: 'touchpad', weight: platform === 'mac' ? 1 : 0 };
  }
  return { device: 'mouse', weight: 2 };
}

/** Notches of one mouse event: 1, or the part of one that a high resolution wheel reports. */
function getNotches(mode: number, delta: number, wheel: number, mac: boolean): number {
  if (mode === 1) return Math.min(1, Math.abs(delta));
  // macOS accelerates a wheel: one event is one step, however far it would scroll
  if (mode !== 0 || mac || wheel === 0) return 1;
  const notches = Math.abs(wheel) / NOTCH;
  // A page zoom of the browser shrinks `wheelDelta` too, so a little less than one is still one
  return notches < 0.6 ? notches : Math.min(3, Math.round(notches));
}

/** Zoom in proportion to the movement: a pinch scales as much as the fingers moved apart. */
const smoothZoom = (delta: number): ViewGesture => ({
  kind: 'zoom',
  factor: Math.exp(-clampScale(delta, -PINCH_MAX_DELTA, PINCH_MAX_DELTA) / 100),
  smooth: true,
});

/**
 * Returns the reader of one viewport: it turns each wheel event into a pan or a zoom, null for an event that moves
 * nothing. It remembers the gesture in progress. `setting` is what a scroll without Ctrl or Cmd does: by its device
 * ('auto'), or the same for both; a pinch zooms whatever it says.
 */
export function createWheelReader(
  platform: WheelPlatform,
  setting: () => ScrollMode = () => 'auto',
): (e: WheelInput) => ViewGesture | null {
  const mac = platform === 'mac';
  /** `sure`: an event of the gesture could only come from its device. */
  let last: { kind: Device | 'pinch'; zoom: boolean; sure: boolean; at: number } | null = null;
  /** When a mouse zoomed last. */
  let turnedAt = -Infinity;

  return (e) => {
    // Read before the deltas: Firefox gives pixels to whoever asks for a delta first
    const mode = e.deltaMode;
    const x = e.deltaX;
    const y = e.deltaY;
    if (x === 0 && y === 0) return null;
    const main = y || x;
    const wheel = (y ? e.wheelDeltaY : e.wheelDeltaX) ?? 0;
    // Without `wheelDelta` an event neither decides nor changes the device
    const read = mode === 0 && wheel === 0 ? null : readDevice(mode, x, y, wheel, platform);
    const at = e.timeStamp;
    const gesture = last && at - last.at < GESTURE_GAP_MS ? last : null;
    const command = e.ctrlKey || e.metaKey;

    // With Ctrl, what is neither a scroll of fingers nor a turn of a wheel is a pinch
    if (e.ctrlKey && mode === 0 && read?.device === 'mouse' && !isWheelTurn(main, wheel)) {
      if (Math.abs(main) < PINCH_MAX_DELTA || gesture?.kind === 'pinch') {
        last = { kind: 'pinch', zoom: true, sure: true, at };
        return smoothZoom(main);
      }
    }

    // The gesture keeps its device unless the event says enough to change it
    let device: Device;
    if (read) {
      const keeps = gesture && gesture.kind !== 'pinch' && read.weight < (gesture.sure ? 2 : 1);
      device = keeps ? (gesture.kind as Device) : read.device;
    } else if (gesture && gesture.kind !== 'pinch') {
      device = gesture.kind;
    } else {
      // Alone, such an event is taken for a line wheel of macOS, elsewhere by its size
      device = mac || Math.abs(main) >= PINCH_MAX_DELTA ? 'mouse' : 'touchpad';
    }
    // Ctrl or Cmd counts as it was at the start: pressing it during the inertia changes nothing
    const zoom = device === 'mouse' || (gesture?.kind === 'touchpad' ? gesture.zoom : command);
    if (read) {
      const sure = (gesture?.kind === device && gesture.sure) || (read.device === device && read.weight === 2);
      last = { kind: device, zoom, sure, at };
    } else if (gesture) {
      gesture.at = at;
    }

    const scroll = setting();
    if (device === 'touchpad') {
      // A swipe straight sideways has nothing to zoom by, so it still pans
      const zooms = zoom || (scroll === 'zoom' && y !== 0);
      return zooms ? smoothZoom(y) : { kind: 'pan', dx: 0 - x, dy: 0 - y };
    }

    // Sideways: a tilt wheel, or Shift as in every scrolling view (macOS turns the delta itself)
    const unit = mode === 1 ? LINE_PX : mode === 2 ? PAGE_PX : 1;
    if (!command && (e.shiftKey || !y)) return { kind: 'pan', dx: 0 - main * unit, dy: 0 };
    if (!command && scroll === 'pan') return { kind: 'pan', dx: 0 - x * unit, dy: 0 - y * unit };
    let notches = getNotches(mode, main, wheel, mac);
    if (mac) {
      notches = Math.min(notches, (at - turnedAt) / MAC_STEP_MS);
      turnedAt = at;
    }
    return { kind: 'zoom', factor: WHEEL_STEP ** (-Math.sign(main) * notches) };
  };
}
