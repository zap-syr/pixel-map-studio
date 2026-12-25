/**
 * Wheel events of a viewport: a mouse wheel zooms, two fingers on a touchpad pan, a pinch zooms. The DOM does not
 * say which device sent an event, so it is told from its numbers, once per gesture.
 *
 * What the numbers are (Chromium sources; Firefox and Safari agree where it matters):
 * - `wheelDelta` of a mouse is 120 per notch, whatever its `deltaY` is (100 px on Windows, accelerated steps of
 *   4.000244140625 px on macOS).
 * - A precision touchpad on Windows has `wheelDelta` = `deltaY`, a trackpad on macOS three times `deltaY`. A mouse
 *   has neither ratio.
 * - A pinch is a wheel event with `ctrlKey`, `deltaY` = -100 * ln(scale) and a `wheelDelta` of one notch.
 */
import { clampScale, type ViewGesture } from './viewZoom';

/** Zoom of one notch of a mouse wheel; the buttons and keys step further. */
const WHEEL_STEP = 1.1;
/** `wheelDelta` of one notch. */
const NOTCH = 120;
/** The smallest `deltaY` of a mouse wheel on macOS; faster turns are multiples of it. */
const MAC_WHEEL_UNIT = 4.000244140625;
/** A pause this long ends a gesture. A touchpad reports every frame, its inertia included. */
const GESTURE_GAP_MS = 250;
/** One event of a pinch moves less than this; a notch of a mouse wheel with Ctrl moves more. */
const PINCH_MAX_DELTA = 50;
/** Pixels of a line, for the browsers that scroll in lines. */
const LINE_PX = 16;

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

interface Reading {
  device: Device;
  /** Only this device can send such an event, so it also ends a gesture of the other one. */
  certain: boolean;
}

const isMacWheelUnit = (delta: number): boolean => {
  const units = Math.abs(delta) / MAC_WHEEL_UNIT;
  return units >= 0.99 && Math.abs(units - Math.round(units)) < 1e-6;
};

/** `wheelDelta` is `ratio` times `delta`, give or take its rounding to a whole number. */
const hasRatio = (wheel: number, delta: number, ratio: number): boolean =>
  Math.abs(Math.abs(wheel) - ratio * Math.abs(delta)) <= 1.01;

function readDevice(mode: number, x: number, y: number, wheel: number): Reading {
  // Only Firefox scrolls in lines, and only for a mouse
  if (mode !== 0) return { device: 'mouse', certain: true };
  // A wheel turns around one axis
  if (x !== 0 && y !== 0) return { device: 'touchpad', certain: true };
  const delta = Math.abs(y || x);
  if (isMacWheelUnit(delta)) return { device: 'mouse', certain: true };
  const ticks = Math.abs(wheel);
  if (ticks === 0) return { device: delta < PINCH_MAX_DELTA ? 'touchpad' : 'mouse', certain: false };
  // Windows: equal, rounded down
  if (ticks <= delta + 0.01 && delta - ticks <= 1) return { device: 'touchpad', certain: false };
  if (hasRatio(wheel, delta, 3)) {
    // 40 px of a trackpad are also exactly one line of a mouse
    return ticks % NOTCH === 0 ? { device: 'mouse', certain: false } : { device: 'touchpad', certain: false };
  }
  return { device: 'mouse', certain: true };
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
 * nothing. It remembers the gesture in progress.
 */
export function createWheelReader(mac: boolean): (e: WheelInput) => ViewGesture | null {
  let last: { kind: Device | 'pinch'; zoom: boolean; at: number } | null = null;

  return (e) => {
    // Read before the deltas: Firefox gives pixels to whoever asks for a delta first
    const mode = e.deltaMode;
    const x = e.deltaX;
    const y = e.deltaY;
    if (x === 0 && y === 0) return null;
    const main = y || x;
    const wheel = (y ? e.wheelDeltaY : e.wheelDeltaX) ?? 0;
    const read = readDevice(mode, x, y, wheel);
    const at = e.timeStamp;
    const gesture = last && at - last.at < GESTURE_GAP_MS ? last : null;
    const command = e.ctrlKey || e.metaKey;

    // With Ctrl, what is neither a scroll of fingers nor a turn of a wheel is a pinch
    if (e.ctrlKey && mode === 0 && read.device === 'mouse') {
      const turn = isMacWheelUnit(main) || hasRatio(wheel, main, 1.2) || hasRatio(wheel, main, 3.6);
      if (!turn && (Math.abs(main) < PINCH_MAX_DELTA || gesture?.kind === 'pinch')) {
        last = { kind: 'pinch', zoom: true, at };
        return smoothZoom(main);
      }
    }

    // The gesture keeps its device unless the event can only come from the other one
    const device = gesture && gesture.kind !== 'pinch' && !read.certain ? gesture.kind : read.device;
    if (device === 'touchpad') {
      // Ctrl or Cmd counts as it was at the start: pressing it during the inertia changes nothing
      const zoom = gesture?.kind === 'touchpad' ? gesture.zoom : command;
      last = { kind: 'touchpad', zoom, at };
      return zoom ? smoothZoom(y) : { kind: 'pan', dx: 0 - x, dy: 0 - y };
    }

    last = { kind: 'mouse', zoom: true, at };
    // Sideways: a tilt wheel, or Shift as in every scrolling view (macOS turns the delta itself)
    if (!command && (e.shiftKey || !y)) {
      return { kind: 'pan', dx: 0 - main * (mode === 1 ? LINE_PX : 1), dy: 0 };
    }
    return { kind: 'zoom', factor: WHEEL_STEP ** (-Math.sign(main) * getNotches(mode, main, wheel, mac)) };
  };
}
