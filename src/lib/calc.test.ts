import { describe, expect, it } from 'vitest';
import { getCanvasLimitError, getPhysicalSizeM, getPreviewPanelRes, getTotalResolution } from './calc';
import { createDefaultPattern } from './defaults';

describe('calc', () => {
  it('computes the total resolution and the physical size of the whole screen', () => {
    const p = createDefaultPattern({ cols: 20, rows: 10, panelResX: 192, panelResY: 192 });
    expect(getTotalResolution(p)).toEqual({ width: 3840, height: 1920 });
    expect(getPhysicalSizeM(p)).toEqual({ width: 10, height: 5 });
  });

  it('keeps square preview cells for square panels', () => {
    const p = createDefaultPattern({ panelResX: 192, physicalWidthMm: 500, physicalHeightMm: 500 });
    expect(getPreviewPanelRes(p)).toEqual({ x: 192, y: 192 });
  });

  it('draws tall preview cells for tall panels and wide cells for wide panels', () => {
    const tall = createDefaultPattern({ panelResX: 168, physicalWidthMm: 500, physicalHeightMm: 1000 });
    const wide = createDefaultPattern({ panelResX: 192, physicalWidthMm: 1000, physicalHeightMm: 500 });
    expect(getPreviewPanelRes(tall)).toEqual({ x: 168, y: 336 });
    expect(getPreviewPanelRes(wide)).toEqual({ x: 192, y: 96 });
  });

  it('does not depend on the real pixel height of the panel and never returns less than 1', () => {
    const a = createDefaultPattern({ panelResX: 192, panelResY: 192 });
    const b = createDefaultPattern({ panelResX: 192, panelResY: 50 });
    expect(getPreviewPanelRes(a)).toEqual(getPreviewPanelRes(b));
    expect(getPreviewPanelRes({ ...a, physicalWidthMm: 100000, physicalHeightMm: 1 }).y).toBe(1);
  });

  it('reports canvas limit errors', () => {
    expect(getCanvasLimitError(3840, 1920)).toBeNull();
    expect(getCanvasLimitError(20000, 100)).toContain('16384');
    expect(getCanvasLimitError(0, 10)).not.toBeNull();
  });
});
