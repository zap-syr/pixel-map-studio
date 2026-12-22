import { describe, expect, it } from 'vitest';
import type { PatternConfig } from '../types/pattern';
import { createDefaultPattern } from './defaults';
import { canvasImageKey, createSizedCache, isScreenImageOpaque, isSlowPng, screenImageKey } from './pdfImages';

const screen = (patch: Partial<PatternConfig> = {}) => createDefaultPattern({ id: 'a', screenName: 'A', ...patch });

describe('screenImageKey', () => {
  it('changes with every input of the image and with nothing else', () => {
    const base = screenImageKey(screen(), 2500, true);
    expect(screenImageKey(screen({ id: 'other' }), 2500, true)).toBe(base);
    expect(screenImageKey(screen({ screenName: 'B' }), 2500, true)).not.toBe(base);
    expect(screenImageKey(screen({ removedPanels: ['1,1'] }), 2500, true)).not.toBe(base);
    expect(screenImageKey(screen(), 3500, true)).not.toBe(base);
    expect(screenImageKey(screen(), 2500, false)).not.toBe(base);
  });
});

describe('canvasImageKey', () => {
  const canvas = (x: number) => ({ id: 'c', name: 'Main', items: [{ id: 'i', patternId: 'a', x, y: 0 }] });

  it('depends on the item positions and on the screens, not on the canvas name', () => {
    const patterns = [screen()];
    const base = canvasImageKey(canvas(0), patterns, 2500);
    expect(canvasImageKey({ ...canvas(0), name: 'Other' }, patterns, 2500)).toBe(base);
    expect(canvasImageKey(canvas(10), patterns, 2500)).not.toBe(base);
    expect(canvasImageKey(canvas(0), [screen({ cols: 3 })], 2500)).not.toBe(base);
    expect(canvasImageKey(canvas(0), patterns, 3500)).not.toBe(base);
  });
});

describe('isScreenImageOpaque', () => {
  it('keeps transparency only for removed panels over a custom frame', () => {
    expect(isScreenImageOpaque({ removedPanels: [] }, true)).toBe(true);
    expect(isScreenImageOpaque({ removedPanels: ['1,1'] }, false)).toBe(true);
    expect(isScreenImageOpaque({ removedPanels: ['1,1'] }, true)).toBe(false);
  });
});

describe('isSlowPng', () => {
  const png = (colorType: number, interlace = 0) => {
    const bytes = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, colorType, 0, 0, interlace, 0];
    return `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`;
  };

  it('finds an alpha channel and interlacing', () => {
    expect(isSlowPng(png(6))).toBe(true);
    expect(isSlowPng(png(4))).toBe(true);
    expect(isSlowPng(png(2, 1))).toBe(true);
    expect(isSlowPng(png(2))).toBe(false);
    expect(isSlowPng('data:image/jpeg;base64,/9j/4AAQ')).toBe(false);
  });
});

describe('createSizedCache', () => {
  it('evicts the least recently used entries over the size limit', () => {
    const cache = createSizedCache<string>(6, (v) => v.length);
    cache.set('a', 'xx');
    cache.set('b', 'xx');
    cache.set('c', 'xx');
    cache.get('a');
    cache.set('d', 'xx');
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe('xx');
  });

  it('keeps the newest entry even when it alone is too large, and can be cleared', () => {
    const cache = createSizedCache<string>(3, (v) => v.length);
    cache.set('a', 'x');
    cache.set('big', 'xxxxx');
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('big')).toBe('xxxxx');
    cache.clear();
    expect(cache.get('big')).toBeUndefined();
  });
});
