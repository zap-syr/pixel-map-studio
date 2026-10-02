import { describe, expect, it } from 'vitest';
import { getCanvasLimitError, getPhysicalAspect, getPhysicalSizeM, getTotalResolution } from './calc';
import { createDefaultPattern } from './defaults';

describe('calc', () => {
  it('computes the total resolution and the physical size of the whole screen', () => {
    const p = createDefaultPattern({ cols: 20, rows: 10, panelResX: 192, panelResY: 192 });
    expect(getTotalResolution(p)).toEqual({ width: 3840, height: 1920 });
    expect(getPhysicalSizeM(p)).toEqual({ width: 10, height: 5 });
  });

  it('derives the physical aspect from the panel size in mm', () => {
    const square = createDefaultPattern({ cols: 4, rows: 2, physicalWidthMm: 500, physicalHeightMm: 500 });
    const tall = createDefaultPattern({ cols: 4, rows: 2, physicalWidthMm: 500, physicalHeightMm: 1000 });
    expect(getPhysicalAspect(square)).toBe(2);
    expect(getPhysicalAspect(tall)).toBe(1);
  });

  it('does not depend on the pixel resolution of the panel', () => {
    const a = createDefaultPattern({ panelResX: 192, panelResY: 192 });
    const b = createDefaultPattern({ panelResX: 168, panelResY: 336 });
    expect(getPhysicalAspect(a)).toBe(getPhysicalAspect(b));
  });

  it('reports canvas limit errors', () => {
    expect(getCanvasLimitError(3840, 1920)).toBeNull();
    expect(getCanvasLimitError(20000, 100)).toContain('16384');
    expect(getCanvasLimitError(0, 10)).not.toBeNull();
  });
});
