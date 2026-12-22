import { describe, expect, it } from 'vitest';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';
import { getOutputLayout, getSlideFrame, getStageViewKey, hitOutput, toScreen } from './projectorStage';

const metrics = getSurfaceMetrics(
  createDefaultSurface({ mode: 'projectors', gridChosen: true, across: 2, down: 2, widthM: 12, heightM: 7.5 }),
);
const size = { width: 1000, height: 800 };

describe('projectors stage', () => {
  it('fits the outputs with a gap of a fixed size on screen', () => {
    const { rects, fitView } = getOutputLayout(size, metrics);
    const [first, second, third, fourth] = rects.map((r) => toScreen(fitView, r));
    expect(second!.x - (first!.x + first!.width)).toBeCloseTo(28);
    expect(third!.y - (first!.y + first!.height)).toBeCloseTo(44);
    // Centered between the insets
    expect(first!.x).toBeCloseTo(1000 - (fourth!.x + fourth!.width));
    expect(first!.x).toBeGreaterThanOrEqual(24 - 1e-6);
    expect(first!.y).toBeGreaterThanOrEqual(44 - 1e-6);
    expect(fourth!.y + fourth!.height).toBeLessThanOrEqual(800 - 68 + 1e-6);
  });

  it('keeps a zoomed view on its content when the stage is resized', () => {
    const wall = getSurfaceMetrics(
      createDefaultSurface({ mode: 'projectors', gridChosen: true, across: 8, down: 4, widthM: 40, heightM: 14 }),
    );
    const before = getOutputLayout({ width: 1920, height: 960 }, wall);
    // A view the user zoomed to, over an output far from the origin
    const view = { scale: before.fitView.scale * 8, x: -900, y: -500 };
    const after = getOutputLayout({ width: 1920, height: 540 }, wall, before.gap);
    expect(after.rects).toEqual(before.rects);
    expect(after.fitView.scale).toBeLessThan(before.fitView.scale);
    const point = toScreen(view, before.rects[30]!);
    expect(hitOutput(after.rects, view, { x: point.x + 5, y: point.y + 5 })?.index).toBe(30);
  });

  it('gives room to the images in a small stage', () => {
    const wall = getSurfaceMetrics(
      createDefaultSurface({ mode: 'projectors', gridChosen: true, across: 8, down: 4, widthM: 40, heightM: 14 }),
    );
    const { rects, fitView } = getOutputLayout({ width: 340, height: 460 }, wall);
    const first = toScreen(fitView, rects[0]!);
    expect(toScreen(fitView, rects[1]!).x - (first.x + first.width)).toBeCloseTo(8);
    expect(toScreen(fitView, rects[8]!).y - (first.y + first.height)).toBeGreaterThanOrEqual(28 - 1e-6);
    expect(first.width).toBeGreaterThan(25);
  });

  it('has nothing to show on an unmeasured stage and survives a tiny one', () => {
    expect(getOutputLayout({ width: 0, height: 0 }, metrics).rects).toEqual([]);
    expect(getOutputLayout({ width: 0, height: 0 }, metrics).fitView).toEqual({ scale: 0, x: 0, y: 0 });
    expect(getOutputLayout({ width: 20, height: 20 }, metrics).fitView.scale).toBeGreaterThan(0);
  });

  it('finds the output and its pixel under a point', () => {
    const { rects, fitView } = getOutputLayout(size, metrics);
    const second = toScreen(fitView, rects[1]!);
    const hit = hitOutput(rects, fitView, { x: second.x + second.width / 2, y: second.y + second.height / 2 });
    expect(hit).toEqual({ index: 1, x: 960, y: 600 });
    expect(hitOutput(rects, fitView, { x: second.x - 10, y: second.y + 1 })).toBeNull();
    expect(hitOutput(rects, { scale: 0, x: 0, y: 0 }, { x: 0, y: 0 })).toBeNull();
  });

  it('slides from one layout to the other', () => {
    const from = [{ x: 0, y: 0, width: 100, height: 50 }];
    const to = [{ x: 100, y: 20, width: 400, height: 200 }];
    expect(getSlideFrame(from, to, 0).rects).toEqual(from);
    expect(getSlideFrame(from, to, 1).rects).toEqual(to);
    const half = getSlideFrame(from, to, 0.5);
    expect(half.progress).toBe(0.5);
    expect(half.rects[0]).toEqual({ x: 50, y: 10, width: 200, height: 100 });
    expect(getSlideFrame(from, to, 7).rects).toEqual(to);
  });

  it('keys a manual zoom by view, surface and geometry', () => {
    expect(getStageViewKey('surfaces', 's', metrics)).toBe(`s|${metrics.width}x${metrics.height}`);
    expect(getStageViewKey('projectors', 's', metrics)).toBe(`s|2x2|${metrics.width}x${metrics.height}`);
  });
});
