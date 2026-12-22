import { describe, expect, it } from 'vitest';
import { FALLBACK_CANVAS_COLORS, readCanvasColors, sameCanvasColors } from './canvasColors';

describe('readCanvasColors', () => {
  it('uses the fallbacks when no property is defined', () => {
    expect(readCanvasColors(() => '')).toEqual(FALLBACK_CANVAS_COLORS);
  });

  it('takes defined properties (trimmed) and keeps the fallback for the rest', () => {
    const colors = readCanvasColors((property) => (property === '--canvas-bg' ? '  #101010 ' : '   '));
    expect(colors.background).toBe('#101010');
    expect(colors.guide).toBe(FALLBACK_CANVAS_COLORS.guide);
  });
});

describe('sameCanvasColors', () => {
  it('compares every color', () => {
    expect(sameCanvasColors(FALLBACK_CANVAS_COLORS, { ...FALLBACK_CANVAS_COLORS })).toBe(true);
    expect(sameCanvasColors(FALLBACK_CANVAS_COLORS, { ...FALLBACK_CANVAS_COLORS, axis: '#000' })).toBe(false);
  });
});
