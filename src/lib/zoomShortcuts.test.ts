import { describe, expect, it } from 'vitest';
import { getZoomShortcut, type ZoomKeyEvent } from './zoomShortcuts';

const key = (code: string, mods: Partial<ZoomKeyEvent> = {}): ZoomKeyEvent => ({
  key: '',
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('getZoomShortcut', () => {
  it('maps Shift+1 and Shift+0 by the physical key', () => {
    expect(getZoomShortcut(key('Digit1', { shiftKey: true, key: '!' }))).toBe('fit');
    expect(getZoomShortcut(key('Digit0', { shiftKey: true, key: ')' }))).toBe('actual');
  });

  it('maps plus and minus, also on the numpad', () => {
    expect(getZoomShortcut(key('Equal'))).toBe('in');
    expect(getZoomShortcut(key('Equal', { shiftKey: true }))).toBe('in');
    expect(getZoomShortcut(key('NumpadAdd'))).toBe('in');
    expect(getZoomShortcut(key('Minus'))).toBe('out');
    expect(getZoomShortcut(key('NumpadSubtract'))).toBe('out');
  });

  it('maps plus and minus by the typed character on layouts where they sit elsewhere', () => {
    expect(getZoomShortcut(key('BracketRight', { key: '+' }))).toBe('in');
    expect(getZoomShortcut(key('Slash', { key: '-' }))).toBe('out');
    expect(getZoomShortcut(key('Slash', { key: '-', shiftKey: false }))).toBe('out');
    expect(getZoomShortcut(key('Minus', { key: '_', shiftKey: true }))).toBe('out');
    // Shift+digit stays on the physical key even if the typed character is a plus or minus
    expect(getZoomShortcut(key('Digit1', { key: '+', shiftKey: true }))).toBe('fit');
  });

  it('ignores plain digits and other Shift combinations', () => {
    expect(getZoomShortcut(key('Digit1'))).toBeNull();
    expect(getZoomShortcut(key('Digit0'))).toBeNull();
    expect(getZoomShortcut(key('Minus', { shiftKey: true }))).toBeNull();
    expect(getZoomShortcut(key('KeyA', { shiftKey: true }))).toBeNull();
  });

  it('leaves Ctrl, Cmd and Alt combinations to the other function and the browser', () => {
    expect(getZoomShortcut(key('Equal', { ctrlKey: true }))).toBeNull();
    expect(getZoomShortcut(key('Minus', { metaKey: true }))).toBeNull();
    expect(getZoomShortcut(key('Digit1', { shiftKey: true, altKey: true }))).toBeNull();
  });
});
