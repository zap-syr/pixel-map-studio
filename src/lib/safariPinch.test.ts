import { describe, expect, it } from 'vitest';
import { listenSafariPinch, type PinchStep } from './safariPinch';

const listen = () => {
  const element = new EventTarget();
  const page = new EventTarget();
  const steps: PinchStep[] = [];
  const pinch = listenSafariPinch(element, (step) => steps.push(step), page);
  const send = (target: EventTarget, type: string, fields: object = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), fields);
    target.dispatchEvent(e);
    return e.defaultPrevented;
  };
  const gesture = (type: string, scale: number) => send(element, type, { scale, clientX: 10, clientY: 20 });
  return { pinch, page, steps, send, gesture };
};

describe('a pinch in Safari', () => {
  it('reports the change since the last event and keeps the page from zooming', () => {
    const { pinch, steps, gesture } = listen();
    expect(pinch.active()).toBe(false);
    expect(gesture('gesturestart', 1)).toBe(true);
    expect(gesture('gesturechange', 1.2)).toBe(true);
    expect(pinch.active()).toBe(true);
    gesture('gesturechange', 1.5);
    expect(gesture('gestureend', 1.5)).toBe(true);
    expect(pinch.active()).toBe(false);
    expect(steps.map((s) => s.factor)).toEqual([1.2, 1.25]);
  });

  it('says which mouse buttons are down', () => {
    const { page, steps, send, gesture } = listen();
    const change = () => {
      gesture('gesturestart', 1);
      gesture('gesturechange', 1.1);
    };
    change();
    send(page, 'pointerdown', { buttons: 1 });
    change();
    send(page, 'pointerup', { buttons: 0 });
    change();
    send(page, 'pointermove', { buttons: 4 });
    change();
    send(page, 'blur');
    change();
    expect(steps.map((s) => s.buttons)).toEqual([0, 1, 0, 4, 0]);
  });

  it('stops listening', () => {
    const { pinch, steps, gesture } = listen();
    pinch.stop();
    gesture('gesturestart', 1);
    gesture('gesturechange', 2);
    expect(steps).toEqual([]);
  });
});
