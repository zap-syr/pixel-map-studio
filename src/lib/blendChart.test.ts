import { describe, expect, it } from 'vitest';
import { CHART, chartY, getRampPath, getSeam, probeChart } from './blendChart';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';

const metrics = (across: number, down: number) =>
  getSurfaceMetrics(createDefaultSurface({ mode: 'projectors', gridChosen: true, across, down }));

describe('blend chart', () => {
  it('shows the seam to the next neighbor, at the end to the previous one', () => {
    expect(getSeam(metrics(3, 1), 0)).toEqual([0, 1]);
    expect(getSeam(metrics(3, 1), 2)).toEqual([1, 2]);
    expect(getSeam(metrics(1, 3), 1)).toEqual([1, 2]);
    expect(getSeam(metrics(1, 3), 2)).toEqual([1, 2]);
    expect(getSeam(metrics(2, 2), 3)).toEqual([2, 3]);
    expect(getSeam(metrics(1, 1), 0)).toBeNull();
    expect(getSeam(metrics(2, 1), 7)).toBeNull();
  });

  it('draws full light up to the overlap and the ramp across it', () => {
    const out = getRampPath(false, true, 'linear', 1);
    expect(out.startsWith(`M${CHART.left} ${chartY(1)} L${CHART.zoneStart} ${chartY(1)} `)).toBe(true);
    expect(out.endsWith(`L${CHART.zoneStart + 100} ${chartY(0)} L${CHART.zoneEnd} ${chartY(0)}`)).toBe(true);
    const fadeIn = getRampPath(true, true, 'linear', 1);
    expect(fadeIn).toContain(`L166 ${chartY(0.5)} `);
    // The level in the PNG is higher than the light it gives
    expect(getRampPath(true, true, 'linear', 1 / 2.2)).toContain(`L166 ${+chartY(0.5 ** (1 / 2.2)).toFixed(1)} `);
    // Without ramps the light stays full across the overlap
    expect(getRampPath(true, false, 'steep', 1)).toContain(`L166 ${chartY(1)} `);
  });

  it('reads the shares at a point of the overlap', () => {
    expect(probeChart(CHART.zoneStart, true, 'smooth')).toEqual({ first: 100, second: 0 });
    expect(probeChart(166, true, 'smooth')).toEqual({ first: 50, second: 50 });
    expect(probeChart(CHART.zoneStart + 25, true, 'linear')).toEqual({ first: 75, second: 25 });
    expect(probeChart(166, false, 'linear')).toEqual({ first: 100, second: 100 });
    expect(probeChart(CHART.zoneStart - 1, true, 'linear')).toBeNull();
    expect(probeChart(CHART.zoneEnd + 1, true, 'linear')).toBeNull();
  });
});
