import { describe, expect, it } from 'vitest';
import { applyViewGesture, clampScale, setViewScaleAround, zoomViewAround } from './viewZoom';

describe('applyViewGesture', () => {
  const view = { x: 100, y: 50, scale: 1 };
  const anchor = { x: 300, y: 250 };

  it('moves the view by the pixels of a pan, without a limit', () => {
    expect(applyViewGesture(view, { kind: 'pan', dx: -500, dy: 7 }, anchor, 0.1, 8)).toEqual({ x: -400, y: 57, scale: 1 });
  });

  it('zooms around the anchor within the limits', () => {
    expect(applyViewGesture(view, { kind: 'zoom', factor: 100 }, anchor, 0.1, 8)).toEqual(
      zoomViewAround(view, 100, anchor, 0.1, 8),
    );
  });
});

describe('zoomViewAround', () => {
  it('keeps the world point under the anchor in place', () => {
    const view = { x: 100, y: 50, scale: 1 };
    const anchor = { x: 300, y: 250 };
    const next = zoomViewAround(view, 2, anchor, 0.1, 10);
    expect(next.scale).toBe(2);
    // world point under the anchor before: (200, 200); after: (anchor - offset) / scale
    expect((anchor.x - next.x) / next.scale).toBeCloseTo(200);
    expect((anchor.y - next.y) / next.scale).toBeCloseTo(200);
  });

  it('limits the scale', () => {
    const view = { x: 0, y: 0, scale: 1 };
    expect(zoomViewAround(view, 100, { x: 0, y: 0 }, 0.1, 8).scale).toBe(8);
    expect(zoomViewAround(view, 0.001, { x: 0, y: 0 }, 0.1, 8).scale).toBe(0.1);
  });

  it('never zooms out when zooming in from a scale above the limit (and the reverse)', () => {
    const fitted = { x: 0, y: 0, scale: 50 };
    expect(zoomViewAround(fitted, 1.25, { x: 0, y: 0 }, 0.05, 8).scale).toBe(50);
    expect(zoomViewAround(fitted, 0.8, { x: 0, y: 0 }, 0.05, 8).scale).toBe(40);
    const tiny = { x: 0, y: 0, scale: 0.01 };
    expect(zoomViewAround(tiny, 0.8, { x: 0, y: 0 }, 0.05, 8).scale).toBe(0.01);
    expect(zoomViewAround(tiny, 1.25, { x: 0, y: 0 }, 0.05, 8).scale).toBeCloseTo(0.0125);
  });

  it('leaves a view without a valid scale alone', () => {
    const view = { x: 0, y: 0, scale: 0 };
    expect(zoomViewAround(view, 2, { x: 10, y: 10 }, 0.1, 8)).toBe(view);
  });
});

describe('setViewScaleAround', () => {
  it('sets an exact scale around the anchor', () => {
    const view = { x: 20, y: 40, scale: 0.5 };
    const anchor = { x: 200, y: 100 };
    const next = setViewScaleAround(view, 1, anchor, 0.05, 8);
    expect(next.scale).toBe(1);
    expect((anchor.x - next.x) / next.scale).toBeCloseTo((anchor.x - view.x) / view.scale);
    expect((anchor.y - next.y) / next.scale).toBeCloseTo((anchor.y - view.y) / view.scale);
  });
});

describe('clampScale', () => {
  it('clamps both ways', () => {
    expect(clampScale(5, 1, 3)).toBe(3);
    expect(clampScale(0.5, 1, 3)).toBe(1);
    expect(clampScale(2, 1, 3)).toBe(2);
  });
});
