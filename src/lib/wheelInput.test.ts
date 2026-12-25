import { describe, expect, it } from 'vitest';
import type { ViewGesture } from './viewZoom';
import { createWheelReader, type WheelInput } from './wheelInput';

// The events follow what Chromium (and, where said, Firefox) puts into the DOM; `wheelDelta` has the opposite sign

type Extra = Partial<WheelInput>;

const event = (deltaY: number, wheelDeltaY: number, extra: Extra = {}): WheelInput => ({
  deltaX: 0,
  deltaY,
  deltaMode: 0,
  wheelDeltaX: 0,
  wheelDeltaY,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  timeStamp: 0,
  ...extra,
});

/** A notch of a mouse wheel on Windows: 100 px and 120, at every display scaling. */
const notch = (direction: 1 | -1, extra: Extra = {}) => event(100 * direction, -120 * direction, extra);
/** Two fingers on a Windows precision touchpad. */
const winFinger = (dx: number, dy: number, extra: Extra = {}) =>
  event(dy, 0 - dy, { deltaX: dx, wheelDeltaX: 0 - dx, ...extra });
/** Two fingers on a Mac trackpad. */
const macFinger = (dx: number, dy: number, extra: Extra = {}) =>
  event(dy, -3 * dy, { deltaX: dx, wheelDeltaX: -3 * dx, ...extra });
/** A mouse on macOS: `steps` accelerated units, `ticks` raw lines. */
const macWheel = (steps: number, ticks: number, extra: Extra = {}) =>
  event(steps * 4.000244140625, -120 * ticks, extra);
/** A pinch that scales by `scale` since the last event. */
const pinch = (scale: number, extra: Extra = {}) =>
  event(-100 * Math.log(scale), scale > 1 ? 120 : -120, { ctrlKey: true, ...extra });

/** Events `gap` ms apart, starting at `start`. */
const run = (events: WheelInput[], { mac = false, gap = 16, start = 1000 } = {}) => {
  const read = createWheelReader(mac);
  return events.map((e, i) => read({ ...e, timeStamp: e.timeStamp || start + i * gap }));
};

const kinds = (gestures: (ViewGesture | null)[]) => gestures.map((g) => g?.kind);
/** The total zoom of a sequence of zoom steps. */
const zoom = (gestures: (ViewGesture | null)[]) =>
  gestures.reduce((total, g) => total * (g?.kind === 'zoom' ? g.factor : Number.NaN), 1);
const pan = (dx: number, dy: number): ViewGesture => ({ kind: 'pan', dx, dy });

describe('a notched mouse wheel', () => {
  it('zooms one step per notch, whatever the display scaling and the page zoom make of its delta', () => {
    for (const [delta, wheel] of [[100, 120], [80, 96], [66.666667, 80], [90.909088, 109], [125, 150]] as const) {
      expect(zoom(run([event(-delta, wheel)]))).toBeCloseTo(1.1);
      expect(zoom(run([event(delta, -wheel)]))).toBeCloseTo(1 / 1.1);
    }
  });

  it('counts the notches that the browser put into one event', () => {
    expect(zoom(run([event(-200, 240)]))).toBeCloseTo(1.1 ** 2);
  });

  it('keeps the step when a notch scrolls one line or the whole page', () => {
    expect(zoom(run([event(-33.333332, 120)]))).toBeCloseTo(1.1);
    expect(zoom(run([event(-1, 120, { deltaMode: 2 })]))).toBeCloseTo(1.1);
  });

  it('zooms the same with Ctrl or Cmd held', () => {
    expect(zoom(run([notch(-1, { ctrlKey: true }), notch(-1, { ctrlKey: true })]))).toBeCloseTo(1.1 ** 2);
    expect(zoom(run([notch(1, { metaKey: true })]))).toBeCloseTo(1 / 1.1);
    expect(zoom(run([event(-33.333332, 120, { ctrlKey: true })]))).toBeCloseTo(1.1);
  });

  it('pans sideways with Shift or with a tilt wheel', () => {
    expect(run([notch(1, { shiftKey: true })])).toEqual([pan(-100, 0)]);
    expect(run([event(0, 0, { deltaX: -100, wheelDeltaX: 120 })])).toEqual([pan(100, 0)]);
  });

  it('turns at once when the wheel turns back', () => {
    const gestures = run([notch(1), notch(1), notch(-1)]);
    expect(gestures.map((g) => g?.kind === 'zoom' && g.factor > 1)).toEqual([false, false, true]);
  });
});

describe('a high resolution or free spinning wheel', () => {
  it('zooms by the part of a notch it reports, so eight eighths make one step', () => {
    const events = Array.from({ length: 8 }, () => event(-12.5, 15));
    expect(zoom(run(events))).toBeCloseTo(1.1);
  });

  it('stays a zoom for the smallest reports', () => {
    expect(kinds(run([event(-3.333333, 4), event(-3.333333, 4)]))).toEqual(['zoom', 'zoom']);
  });

  it('does not take more than three steps from one event', () => {
    expect(zoom(run([event(-2000, 2400)]))).toBeCloseTo(1.1 ** 3);
  });
});

describe('a Windows precision touchpad', () => {
  const swipe = [1, 4, 11, 27, 52, 81, 120, 96, 61, 40, 22, 9, 3, 1, 1];

  it('pans 1:1 through a swipe and its inertia', () => {
    const gestures = run(swipe.map((dy) => winFinger(0, dy)));
    expect(gestures).toEqual(swipe.map((dy) => pan(0, -dy)));
  });

  it('pans both ways at once and turns back without a break', () => {
    expect(run([winFinger(3, 7), winFinger(12, -5), winFinger(-9, 0)])).toEqual([pan(-3, -7), pan(-12, 5), pan(9, 0)]);
  });

  it('pans when the page is zoomed and the values are rounded', () => {
    expect(kinds(run([event(6.363636, -6), event(1.818181, -1), event(0.909090, 0)]))).toEqual(['pan', 'pan', 'pan']);
  });

  it('zooms with Ctrl held from the start, and stays so when Ctrl is let go during the inertia', () => {
    const gestures = run([winFinger(0, -20, { ctrlKey: true }), winFinger(0, -10, { ctrlKey: true }), winFinger(0, -5)]);
    expect(kinds(gestures)).toEqual(['zoom', 'zoom', 'zoom']);
    expect(zoom(gestures)).toBeCloseTo(Math.exp(0.35));
  });

  it('stays a pan when Ctrl goes down during the inertia', () => {
    expect(kinds(run([winFinger(0, 40), winFinger(0, 30, { ctrlKey: true })]))).toEqual(['pan', 'pan']);
  });

  it('reads the next gesture anew after a pause', () => {
    const read = createWheelReader(false);
    expect(read(winFinger(0, 30, { timeStamp: 1000 }))?.kind).toBe('pan');
    expect(read(winFinger(0, 30, { ctrlKey: true, timeStamp: 1400 }))?.kind).toBe('zoom');
  });
});

describe('a pinch', () => {
  it('zooms as much as the fingers moved apart', () => {
    const scales = [1.01, 1.04, 1.08, 1.05, 0.97];
    const gestures = run(scales.map((s) => pinch(s)));
    expect(zoom(gestures)).toBeCloseTo(scales.reduce((a, b) => a * b));
    expect(gestures.every((g) => g?.kind === 'zoom' && g.smooth)).toBe(true);
  });

  it('is a pinch on macOS too', () => {
    expect(zoom(run([pinch(1.02), pinch(1.3)], { mac: true }))).toBeCloseTo(1.02 * 1.3);
  });

  it('limits a jump of the fingers instead of taking it for a wheel', () => {
    const [, jump] = run([pinch(1.1), pinch(3)]);
    expect(jump).toMatchObject({ kind: 'zoom', factor: Math.exp(0.5), smooth: true });
  });

  it('zooms in the middle of a scroll, which pans again afterwards', () => {
    expect(kinds(run([winFinger(0, 3), pinch(1.05), pinch(1.05), winFinger(0, 3)]))).toEqual([
      'pan',
      'zoom',
      'zoom',
      'pan',
    ]);
  });
});

describe('a Mac trackpad', () => {
  it('pans through a flick, also where a delta is one line of a mouse', () => {
    const swipe = [1, 6, 18, 40, 80, 57, 40, 12, 2];
    expect(run(swipe.map((dy) => macFinger(0, dy)), { mac: true })).toEqual(swipe.map((dy) => pan(0, -dy)));
  });

  it('pans diagonally', () => {
    expect(run([macFinger(5, -2)], { mac: true })).toEqual([pan(-5, 2)]);
  });

  it('zooms with Cmd', () => {
    expect(zoom(run([macFinger(0, -10, { metaKey: true })], { mac: true }))).toBeCloseTo(Math.exp(0.1));
  });
});

describe('a mouse on macOS', () => {
  it('zooms one step per event, however much the system accelerates it', () => {
    for (const [steps, ticks] of [[1, 1], [13, 3], [120, 9], [10, 1]] as const) {
      expect(zoom(run([macWheel(steps, ticks)], { mac: true }))).toBeCloseTo(1 / 1.1);
    }
  });

  it('is told apart in Safari, where wheelDelta is three times the delta', () => {
    expect(zoom(run([event(-4.000244140625, 12)], { mac: true }))).toBeCloseTo(1.1);
  });

  it('pans sideways when macOS turned the delta because of Shift', () => {
    const turned = event(0, 0, { deltaX: 4.000244140625, wheelDeltaX: -120, shiftKey: true });
    expect(run([turned], { mac: true })).toEqual([pan(-4.000244140625, 0)]);
  });

  it('zooms with Ctrl', () => {
    expect(zoom(run([macWheel(1, 1, { ctrlKey: true })], { mac: true }))).toBeCloseTo(1 / 1.1);
  });
});

describe('Firefox', () => {
  it('zooms one step per notch in line mode', () => {
    expect(zoom(run([event(-3, 120, { deltaMode: 1 })]))).toBeCloseTo(1.1);
  });

  it('pans sideways by lines as pixels', () => {
    expect(run([event(3, -120, { deltaMode: 1, shiftKey: true })])).toEqual([pan(-48, 0)]);
  });

  it('pans with a touchpad, which reports pixels', () => {
    expect(run([event(14, -42)])).toEqual([pan(0, -14)]);
  });

  it('asks for the delta mode before the deltas, as Firefox needs', () => {
    const asked: string[] = [];
    const lines: Record<string, unknown> = { ...event(3, -120, { deltaMode: 1 }) };
    const traced = new Proxy(lines, {
      get: (target, key: string) => {
        asked.push(key);
        return target[key];
      },
    });
    createWheelReader(false)(traced as unknown as WheelInput);
    expect(asked[0]).toBe('deltaMode');
  });
});

describe('a change of device within one breath', () => {
  it('zooms at a mouse notch right after a touchpad scroll', () => {
    expect(kinds(run([winFinger(0, 30), winFinger(0, 12), notch(1)]))).toEqual(['pan', 'pan', 'zoom']);
    expect(kinds(run([winFinger(0, 30), notch(1, { ctrlKey: true })]))).toEqual(['pan', 'zoom']);
    expect(kinds(run([macFinger(0, 3), macWheel(1, 1)], { mac: true }))).toEqual(['pan', 'zoom']);
  });

  it('pans at a diagonal scroll right after a notch', () => {
    expect(kinds(run([notch(1), winFinger(2, 3)]))).toEqual(['zoom', 'pan']);
  });

  it('keeps a wheel a wheel when one of its events looks like a touchpad', () => {
    expect(kinds(run([notch(1), winFinger(0, 3)]))).toEqual(['zoom', 'zoom']);
  });
});

it('ignores an event without movement', () => {
  expect(run([event(0, 0)])).toEqual([null]);
});
