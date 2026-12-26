import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';
import { getCursorHint, getStageFit, getSurfaceOverlay, type Bracket } from './surfaceStage';
import { lighten } from './themes';

const size = { width: 1200, height: 800 };
const palette = { text: 'text', muted: 'muted', warning: 'warning' };
const measure = (text: string) => text.length * 7;

function overlayOf(overrides: Partial<SurfaceConfig>) {
  const s = createDefaultSurface({ mode: 'projectors', ...overrides });
  const metrics = getSurfaceMetrics(s);
  const view = getStageFit(size, s, metrics);
  return { s, metrics, view, overlay: getSurfaceOverlay(s, metrics, view, size, palette, measure, 'metric') };
}

const labels = (brackets: Bracket[]) => brackets.map((b) => b.label?.text);

/** Screen span of a label along the edge, for brackets at the same height. */
function span(b: Bracket): [number, number] {
  const half = measure(b.label?.text ?? '') / 2;
  const middle = (b.from + b.to) / 2;
  return [middle - half, middle + half];
}

describe('getStageFit', () => {
  it('fits the image into the room left by the brackets and the toolbar', () => {
    const s = createDefaultSurface();
    const view = getStageFit(size, s, getSurfaceMetrics(s));
    expect(view.scale).toBeCloseTo((1200 - 64) / 2700);
    expect(view.x).toBeCloseTo(32);
  });

  it('gives no view before the stage is measured', () => {
    const s = createDefaultSurface();
    expect(getStageFit({ width: 0, height: 0 }, s, getSurfaceMetrics(s)).scale).toBe(0);
  });
});

describe('getSurfaceOverlay', () => {
  it('names the columns and measures the overlaps', () => {
    const { overlay } = overlayOf({ widthM: 18, heightM: 4.5, across: 3 });
    expect(labels(overlay.brackets)).toEqual(['PJ 1, 7.2 m', 'PJ 2, 7.2 m', 'PJ 3, 7.2 m', 'Overlap 1.8 m', 'Overlap 1.8 m']);
    expect(overlay.spill).toBe(false);
    expect(overlay.guides).toHaveLength(6);
  });

  it('shows the spill as a warning', () => {
    const { overlay } = overlayOf({ widthM: 18, heightM: 4.5, across: 3, autoOverlap: false, overlap: 0.15 });
    expect(overlay.spill).toBe(true);
    expect(overlay.brackets.filter((b) => b.color === 'warning')).toHaveLength(2);
  });

  it('measures the rows of a grid on the left and keeps the column texts short', () => {
    const { overlay } = overlayOf({ widthM: 12, heightM: 7.5, across: 2, down: 2 });
    const rows = overlay.brackets.filter((b) => b.axis === 'y' && b.color === 'muted');
    expect(rows).toHaveLength(2);
    expect(overlay.brackets[0]?.label?.text).toMatch(/^[\d.]+ m$/);
  });

  it('never writes one text over another on the same line', () => {
    for (const widthM of [3, 12, 40, 200]) {
      const { overlay } = overlayOf({ widthM, heightM: 4.5, across: 8, down: 4 });
      const placed = overlay.brackets.filter((b) => b.axis === 'x' && b.label);
      for (const a of placed) {
        for (const b of placed) {
          if (a === b || a.at !== b.at || a.label?.inline !== b.label?.inline) continue;
          const [a1, a2] = span(a);
          const [b1, b2] = span(b);
          expect(a2 <= b1 || b2 <= a1).toBe(true);
        }
      }
    }
  });
});

describe('getCursorHint', () => {
  it('counts meters from the grid origin, up and to the right as positive', () => {
    const s = createDefaultSurface();
    const metrics = getSurfaceMetrics(s);
    const view = { scale: 1, x: 0, y: 0 };
    expect(getCursorHint(s, metrics, view, { x: 1620, y: 270 }, 'metric')).toBe('Cursor: x 1 m, y 1 m');
    expect(getCursorHint(s, metrics, view, { x: 1620, y: 270 }, 'imperial')).toBe('Cursor: x 3\' 3", y 3\' 3"');
    expect(getCursorHint(s, metrics, view, { x: -1, y: 0 }, 'metric')).toBeNull();
  });
});

describe('lighten', () => {
  it('mixes a theme color with white', () => {
    expect(lighten('#000000', 0.25)).toBe('rgb(64, 64, 64)');
  });
});
