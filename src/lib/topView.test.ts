import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';
import { TOP_VIEW, getTopView } from './topView';

const view = (extra: Partial<SurfaceConfig>, selected = 0) => {
  const s = createDefaultSurface({
    mode: 'projectors',
    gridChosen: true,
    across: 3,
    down: 1,
    widthM: 18,
    heightM: 4.5,
    ...extra,
  });
  const metrics = getSurfaceMetrics(s);
  return { metrics, result: getTopView(s, metrics, selected) };
};

describe('top view', () => {
  it('draws the projectors of the chosen row, to scale', () => {
    const { metrics, result } = view({ across: 2, down: 2 }, 3);
    expect(result.beams.map((b) => [b.index, b.selected])).toEqual([
      [2, false],
      [3, true],
    ]);
    const scale = (result.image.x2 - result.image.x1) / (metrics.width * metrics.mPerPx);
    expect(result.lensY - TOP_VIEW.wallY).toBeCloseTo(1.2 * metrics.outputWidthM * scale);
    expect(result.beams[0]!.x2 - result.beams[0]!.x1).toBeCloseTo(metrics.outputWidthM * scale);
    expect(result.wall.x2 - result.wall.x1).toBeCloseTo(18 * scale);
  });

  it('stays within the figure for the shortest and the longest lens', () => {
    for (const throwRatio of [0.2, 15]) {
      const { result } = view({ throwRatio });
      expect(result.lensY).toBeLessThanOrEqual(TOP_VIEW.wallY + 108 + 1e-6);
      expect(result.image.x1).toBeGreaterThanOrEqual(TOP_VIEW.width / 2 - 126 - 1e-6);
      expect(result.image.x2).toBeLessThanOrEqual(TOP_VIEW.width / 2 + 126 + 1e-6);
      expect(result.distanceX).toBeGreaterThan(0);
    }
  });
});
