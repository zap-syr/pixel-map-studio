import { describe, expect, it } from 'vitest';
import { layoutFrames, zoomLayout, FRAME_SPACING, toStageRect } from './layout';
import { uhd } from './testFixtures';
import {
  applyOutputGesture,
  centerLayout,
  getZoomScale,
  MAX_OUTPUT_ZOOM,
  MIN_OUTPUT_ZOOM,
  zoomOutputView,
} from './view';

const outputs = [uhd(1), uhd(2), uhd(3)];
const fit = layoutFrames(outputs, 0.1, 800, FRAME_SPACING);
const layoutAt = (scale: number) => zoomLayout(fit, outputs, scale, FRAME_SPACING);

/** Where a point of an output is on the stage. */
function onStage(view: { x: number; y: number; scale: number }, index: number, x: number, y: number) {
  const frame = layoutAt(view.scale).frames[index]!;
  const rect = toStageRect(frame, view.scale, { x, y, width: 0, height: 0 });
  return [rect.x + view.x, rect.y + view.y];
}

describe('zoom of the output stage', () => {
  it('holds the point of the output under the pointer, in any frame', () => {
    const view = { x: 40, y: 60, scale: 0.1 };
    for (const [index, x, y] of [
      [0, 0, 0],
      [1, 1000, 500],
      [2, 3840, 2160],
    ] as const) {
      const [ax, ay] = onStage(view, index, x, y);
      const next = zoomOutputView(view, 0.4, { x: ax!, y: ay! }, layoutAt);
      const [bx, by] = onStage(next, index, x, y);
      expect([bx, by]).toEqual([expect.closeTo(ax!, 6), expect.closeTo(ay!, 6)]);
    }
  });

  it('comes back to the same view when zoomed out again', () => {
    const view = { x: 40, y: 60, scale: 0.1 };
    const anchor = { x: 500, y: 200 };
    const back = zoomOutputView(zoomOutputView(view, 0.25, anchor, layoutAt), 0.1, anchor, layoutAt);
    expect([back.x, back.y]).toEqual([expect.closeTo(40, 6), expect.closeTo(60, 6)]);
  });

  it('keeps the rows of Fit', () => {
    expect(layoutAt(1).rows).toEqual(fit.rows);
  });

  it('works without frames', () => {
    const empty = () => layoutFrames([], 1, 800);
    expect(zoomOutputView({ x: 0, y: 0, scale: 1 }, 2, { x: 10, y: 10 }, empty)).toEqual({ x: -10, y: -10, scale: 2 });
  });

  it('stays within the limits and never turns around past them', () => {
    expect(getZoomScale(1, 1000)).toBe(MAX_OUTPUT_ZOOM);
    expect(getZoomScale(1, 0.000001)).toBe(MIN_OUTPUT_ZOOM);
    expect(getZoomScale(0.001, 0.5)).toBe(0.001);
    expect(getZoomScale(0.001, 2)).toBe(0.002);
  });

  it('pans by the gesture and zooms around the pointer', () => {
    const view = { x: 40, y: 60, scale: 0.1 };
    expect(applyOutputGesture(view, { kind: 'pan', dx: 5, dy: -3 }, { x: 0, y: 0 }, layoutAt)).toEqual({
      x: 45,
      y: 57,
      scale: 0.1,
    });
    expect(applyOutputGesture(view, { kind: 'zoom', factor: 2 }, { x: 40, y: 84 }, layoutAt).scale).toBe(0.2);
  });
});

describe('centering', () => {
  it('centers a small layout and starts a large one at the top left', () => {
    expect(centerLayout({ width: 100, height: 100 }, { width: 800, height: 600 }, 1)).toEqual({ x: 350, y: 248, scale: 1 });
    expect(centerLayout({ width: 2000, height: 2000 }, { width: 800, height: 600 }, 1)).toEqual({ x: 20, y: 52, scale: 1 });
  });
});
