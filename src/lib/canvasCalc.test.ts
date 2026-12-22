import { describe, expect, it } from 'vitest';
import type { CanvasItem, Rect } from '../types/canvas';
import { createDefaultPattern } from './defaults';
import {
  ORIGIN_TARGETS,
  computeSnap,
  computeSnapToTargets,
  getBounds,
  getPanelLineTargets,
  getMoveForPosition,
  getPositionForOffset,
  getPositionOffset,
  mergeSnapTargets,
  getCanvasResolution,
  getItemRects,
  getItemsInRect,
  getNextItemPosition,
  getOffsetLabel,
  getScreenCaption,
  getSelectionBounds,
  limitNudge,
  MAX_POSITION_PX,
} from './canvasCalc';

const left: Rect = { x: 0, y: 0, width: 1680, height: 672 };
const right: Rect = { x: 1680, y: 0, width: 840, height: 672 };

describe('getItemsInRect / getSelectionBounds', () => {
  const entries = [
    { item: { id: 'a', patternId: 'p', x: 0, y: 0 }, rect: left },
    { item: { id: 'b', patternId: 'p', x: 1680, y: 0 }, rect: right },
  ];

  it('selects screens that partially overlap the marquee', () => {
    expect(getItemsInRect(entries, { x: 1600, y: 100, width: 200, height: 50 })).toEqual(['a', 'b']);
    expect(getItemsInRect(entries, { x: 1700, y: 100, width: 50, height: 50 })).toEqual(['b']);
  });

  it('works for any drag direction', () => {
    expect(getItemsInRect(entries, { x: 1750, y: 150, width: -50, height: -50 })).toEqual(['b']);
  });

  it('returns nothing for an empty area and ignores touching edges', () => {
    expect(getItemsInRect(entries, { x: 3000, y: 0, width: 100, height: 100 })).toEqual([]);
    expect(getItemsInRect(entries, { x: 2520, y: 0, width: 100, height: 100 })).toEqual([]);
  });

  it('computes the bounding rectangle of a selection', () => {
    expect(getSelectionBounds([left, right])).toEqual({ x: 0, y: 0, width: 2520, height: 672 });
    expect(getSelectionBounds([])).toBeNull();
  });
});

describe('getBounds / getCanvasResolution', () => {
  it('returns null and 0x0 for an empty canvas', () => {
    expect(getBounds([])).toBeNull();
    expect(getCanvasResolution(null)).toEqual({ width: 0, height: 0 });
  });

  it('computes the enclosing resolution of docked screens', () => {
    const bounds = getBounds([left, right]);
    expect(bounds).toEqual({ minX: 0, minY: 0, maxX: 2520, maxY: 672 });
    expect(getCanvasResolution(bounds)).toEqual({ width: 2520, height: 672 });
  });

  it('works with negative coordinates and gaps', () => {
    const bounds = getBounds([
      { x: -100, y: -50, width: 200, height: 100 },
      { x: 500, y: 300, width: 100, height: 100 },
    ]);
    expect(getCanvasResolution(bounds)).toEqual({ width: 700, height: 450 });
  });
});

describe('getOffsetLabel', () => {
  it('gives TL:0,0 for the first screen and TL:1680,0 for the docked one', () => {
    const bounds = getBounds([left, right]);
    if (!bounds) throw new Error('bounds expected');
    expect(getOffsetLabel(left, bounds)).toBe('TL:0,0');
    expect(getOffsetLabel(right, bounds)).toBe('TL:1680,0');
  });

  it('is relative to the top-left of the bounds, not to the origin', () => {
    const a: Rect = { x: 300, y: 200, width: 100, height: 100 };
    const b: Rect = { x: 400, y: 250, width: 100, height: 100 };
    const bounds = getBounds([a, b]);
    if (!bounds) throw new Error('bounds expected');
    expect(getOffsetLabel(a, bounds)).toBe('TL:0,0');
    expect(getOffsetLabel(b, bounds)).toBe('TL:100,50');
  });
});

describe('getScreenCaption', () => {
  it('words the position relative to the bounds', () => {
    const bounds = getBounds([left, right]);
    if (!bounds) throw new Error('bounds expected');
    expect(getScreenCaption('WALL', right, bounds)).toBe('WALL, 840 x 672 px, at 1680, 0');
    expect(getScreenCaption('', left, bounds)).toBe('Untitled, 1680 x 672 px, at 0, 0');
  });
});

describe('getItemRects', () => {
  it('uses the pattern resolution and skips items with missing patterns', () => {
    const pattern = createDefaultPattern({ cols: 2, rows: 1, panelResX: 100, panelResY: 50 });
    const items: CanvasItem[] = [
      { id: 'i1', patternId: pattern.id, x: 10, y: 20 },
      { id: 'i2', patternId: 'deleted', x: 0, y: 0 },
    ];
    const rects = getItemRects(items, [pattern]);
    expect(rects).toHaveLength(1);
    expect(rects[0]?.rect).toEqual({ x: 10, y: 20, width: 200, height: 50 });
  });
});

describe('getNextItemPosition', () => {
  it('starts at the origin and then docks to the right of existing screens', () => {
    expect(getNextItemPosition([])).toEqual({ x: 0, y: 0 });
    expect(getNextItemPosition([left, right])).toEqual({ x: 2520, y: 0 });
  });
});

describe('snapping to the origin and panel divisions', () => {
  it('snaps the top-left corner to the canvas origin (0, 0)', () => {
    const result = computeSnapToTargets({ x: 6, y: -5, width: 100, height: 100 }, ORIGIN_TARGETS, 10);
    expect(result).toMatchObject({ x: 0, y: 0, verticalGuides: [0], horizontalGuides: [0] });
  });

  it('lists every panel division including the outer edges', () => {
    const targets = getPanelLineTargets({ x: 100, y: 0, width: 600, height: 200 }, 200, 100);
    expect(targets.x).toEqual([100, 300, 500, 700]);
    expect(targets.y).toEqual([0, 100, 200]);
  });

  it('skips axes whose panels are narrower than the minimum spacing', () => {
    const targets = getPanelLineTargets({ x: 0, y: 0, width: 600, height: 200 }, 200, 100, 150);
    expect(targets.x).toEqual([0, 200, 400, 600]);
    expect(targets.y).toEqual([]);
  });

  it('snaps an edge to a panel division of another screen', () => {
    const panels = getPanelLineTargets({ x: 0, y: 0, width: 600, height: 200 }, 200, 100);
    // right edge of the dragged screen (258 + 140 = 398) is 2 px from the division at 400
    const result = computeSnapToTargets({ x: 258, y: 500, width: 140, height: 50 }, panels, 10);
    expect(result.x).toBe(260);
    expect(result.verticalGuides).toEqual([400]);
  });

  it('merges target sets', () => {
    expect(mergeSnapTargets(ORIGIN_TARGETS, { x: [5], y: [] })).toEqual({ x: [0, 5], y: [0] });
  });
});

describe('getPositionForOffset', () => {
  it('places a screen relative to the top-left of the bounds', () => {
    const bounds = getBounds([left, right]);
    if (!bounds) throw new Error('bounds expected');
    expect(getPositionForOffset(bounds, 1680, 0)).toEqual({ x: 1680, y: 0 });
    expect(getPositionForOffset({ minX: -100, minY: 50, maxX: 0, maxY: 0 }, 40, 10)).toEqual({ x: -60, y: 60 });
  });
});

describe('getPositionOffset / getMoveForPosition', () => {
  const middle: Rect = { x: 900, y: 100, width: 200, height: 200 };

  it('reads the position from the top-left of the bounds, 0 for the leftmost and topmost screen', () => {
    expect(getPositionOffset(right, [left, middle])).toEqual({ x: 1680, y: 0 });
    expect(getPositionOffset(middle, [left, right])).toEqual({ x: 900, y: 100 });
    expect(getPositionOffset(left, [right, middle])).toEqual({ x: 0, y: 0 });
  });

  it('solves the target against the screens that stay, also for the leftmost screen', () => {
    // The others start at x = 900, so offset 50 puts the leftmost screen at 950 (not back at 0)
    expect(getMoveForPosition(left, [right, middle], 50, 0)).toEqual({ dx: 950, dy: 0 });
    const moved = { ...left, x: left.x + 950 };
    expect(getPositionOffset(moved, [right, middle])).toEqual({ x: 50, y: 0 });
  });

  it('moves a middle screen to the requested offset', () => {
    expect(getMoveForPosition(middle, [left, right], 10, 40)).toEqual({ dx: -890, dy: -60 });
    expect(getMoveForPosition(middle, [left, right], 0, 0)).toEqual({ dx: -900, dy: -100 });
  });

  it('moves a multi-selection by its bounding rect', () => {
    const group = getSelectionBounds([middle, right]);
    if (!group) throw new Error('bounds expected');
    // The unselected screen is at x 0, y 0: the group goes to offset (100, 20)
    expect(getMoveForPosition(group, [left], 100, 20)).toEqual({ dx: 100 - 900, dy: 20 - 0 });
  });

  it('clamps negative offsets to 0 and does nothing without other screens', () => {
    expect(getMoveForPosition(middle, [left, right], -50, -5)).toEqual({ dx: -900, dy: -100 });
    expect(getMoveForPosition(middle, [], 10, 10)).toEqual({ dx: 0, dy: 0 });
    expect(getPositionOffset(middle, [])).toEqual({ x: 0, y: 0 });
  });
});

describe('limitNudge', () => {
  it('passes a step through, so plus then minus returns to the start', () => {
    const x = left.x + limitNudge(getPositionOffset(left, [right]).x, 1);
    expect(x).toBe(1);
    expect(x + limitNudge(getPositionOffset({ ...left, x }, [right]).x, -1)).toBe(left.x);
  });

  it('allows a step back at position 0 and stops at the maximum', () => {
    expect(limitNudge(0, -10)).toBe(-10);
    expect(limitNudge(MAX_POSITION_PX - 3, 10)).toBe(3);
    expect(limitNudge(MAX_POSITION_PX + 5, 1)).toBe(0);
  });
});

describe('computeSnap', () => {
  it('docks the left edge of the dragged screen to the right edge of another', () => {
    const dragged: Rect = { x: 1690, y: 5, width: 840, height: 672 };
    const result = computeSnap(dragged, [left], 10);
    expect(result.x).toBe(1680);
    expect(result.y).toBe(0);
    expect(result.verticalGuides).toEqual([1680]);
    expect(result.horizontalGuides).toEqual([0]);
  });

  it('snaps the right edge to the left edge of another screen', () => {
    const dragged: Rect = { x: -845, y: 0, width: 840, height: 672 };
    expect(computeSnap(dragged, [left], 10).x).toBe(-840);
  });

  it('snaps centers together', () => {
    const dragged: Rect = { x: 145, y: 1000, width: 200, height: 100 }; // center 245
    const target: Rect = { x: 0, y: 0, width: 500, height: 100 }; // center 250
    const result = computeSnap(dragged, [target], 10);
    expect(result.x).toBe(150);
    expect(result.verticalGuides).toEqual([250]);
  });

  it('does nothing outside the threshold', () => {
    const dragged: Rect = { x: 1700, y: 100, width: 840, height: 672 };
    const result = computeSnap(dragged, [left], 10);
    expect(result).toEqual({ x: 1700, y: 100, verticalGuides: [], horizontalGuides: [] });
  });

  it('picks the closest candidate when several are in range', () => {
    const a: Rect = { x: 0, y: 0, width: 100, height: 100 };
    const b: Rect = { x: 110, y: 0, width: 100, height: 100 };
    // dragged left edge at 104: 6 from a's right edge (100) and 6 from b's left (110) -> first wins on tie;
    // use 107 to make b (3 away) clearly closer
    const result = computeSnap({ x: 107, y: 500, width: 50, height: 50 }, [a, b], 10);
    expect(result.x).toBe(110);
  });

  it('returns the original position when there is nothing to snap to', () => {
    const result = computeSnap({ x: 5, y: 7, width: 10, height: 10 }, [], 10);
    expect(result).toEqual({ x: 5, y: 7, verticalGuides: [], horizontalGuides: [] });
  });
});
