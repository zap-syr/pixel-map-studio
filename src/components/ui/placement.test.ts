import { describe, expect, it } from 'vitest';
import { computePlacement, type PlacementInput } from './placement';

const base: PlacementInput = {
  anchor: { x: 100, y: 100, width: 200, height: 32 },
  size: { width: 200, height: 300 },
  viewport: { width: 1000, height: 800 },
  side: 'bottom',
  align: 'start',
  offset: 4,
  margin: 8,
};

describe('computePlacement', () => {
  it('places beside the trigger, level with it, and on the left only where the right has no room', () => {
    const beside: PlacementInput = { ...base, side: 'right', offset: 1, shift: -5 };
    expect(computePlacement(beside)).toMatchObject({ x: 301, y: 95, side: 'right' });
    expect(computePlacement({ ...beside, anchor: { x: 700, y: 100, width: 200, height: 32 } }).x).toBe(499);
    // Moved up where it would reach past the window
    expect(computePlacement({ ...beside, anchor: { x: 100, y: 700, width: 200, height: 32 } }).y).toBe(800 - 8 - 300);
  });

  it('places below the trigger when there is room', () => {
    const p = computePlacement(base);
    expect(p.side).toBe('bottom');
    expect(p.y).toBe(136);
    expect(p.x).toBe(100);
  });

  it('flips above when the room below is too small and above is larger', () => {
    const p = computePlacement({ ...base, anchor: { x: 100, y: 600, width: 200, height: 32 } });
    expect(p.side).toBe('top');
    // 300 tall list ends 4 px above the trigger
    expect(p.y).toBe(600 - 4 - 300);
    expect(p.maxHeight).toBe(600 - 8 - 4);
  });

  it('keeps the preferred side when the opposite side is not larger', () => {
    const p = computePlacement({
      ...base,
      anchor: { x: 0, y: 150, width: 100, height: 32 },
      viewport: { width: 1000, height: 400 },
    });
    // below: 400 - 8 - 182 - 4 = 206, above: 150 - 8 - 4 = 138
    expect(p.side).toBe('bottom');
    expect(p.maxHeight).toBe(206);
  });

  it('only flips when less than the flip threshold fits', () => {
    const input = { ...base, anchor: { x: 100, y: 500, width: 200, height: 32 }, flipThreshold: 240 };
    // space below: 800 - 8 - 532 - 4 = 256 >= 240, stays below although the list is 300 tall
    const p = computePlacement(input);
    expect(p.side).toBe('bottom');
    expect(p.maxHeight).toBe(256);
  });

  it('caps the height at maxHeight', () => {
    const p = computePlacement({ ...base, maxHeight: 200 });
    expect(p.maxHeight).toBe(200);
  });

  it('shifts horizontally to stay inside the viewport', () => {
    const right = computePlacement({ ...base, anchor: { x: 900, y: 100, width: 80, height: 32 } });
    expect(right.x).toBe(1000 - 8 - 200);
    const left = computePlacement({ ...base, align: 'end', anchor: { x: 20, y: 100, width: 80, height: 32 } });
    expect(left.x).toBe(8);
  });

  it('centers on the trigger', () => {
    const p = computePlacement({ ...base, align: 'center', size: { width: 100, height: 20 } });
    expect(p.x).toBe(150);
  });

  it('uses a short element height for the top position', () => {
    const p = computePlacement({
      ...base,
      side: 'top',
      anchor: { x: 100, y: 300, width: 40, height: 28 },
      size: { width: 80, height: 24 },
      offset: 6,
    });
    expect(p.side).toBe('top');
    expect(p.y).toBe(300 - 6 - 24);
  });
});
