import { describe, expect, it } from 'vitest';
import { countActivePanels, getPanelAtPoint, hasSameGeometry, pruneRemovedPanels, setPanelRemoved } from './panels';

const grid = { cols: 4, rows: 3 };

describe('setPanelRemoved', () => {
  it('toggles a panel off and on', () => {
    const removed = setPanelRemoved([], 2, 3, grid);
    expect(removed).toEqual(['2,3']);
    expect(setPanelRemoved(removed, 2, 3, grid)).toEqual([]);
  });

  it('forces a state and never adds duplicates', () => {
    const once = setPanelRemoved([], 1, 1, grid, true);
    expect(setPanelRemoved(once, 1, 1, grid, true)).toEqual(['1,1']);
    expect(setPanelRemoved(once, 1, 1, grid, false)).toEqual([]);
  });

  it('ignores panels outside the grid', () => {
    expect(setPanelRemoved([], 4, 1, grid)).toEqual([]);
    expect(setPanelRemoved([], 1, 5, grid)).toEqual([]);
    expect(setPanelRemoved([], 0, 1, grid)).toEqual([]);
  });
});

describe('pruneRemovedPanels / countActivePanels', () => {
  it('drops panels outside a shrunk grid, malformed keys and duplicates', () => {
    expect(pruneRemovedPanels(['1,1', '3,4', '1,1', 'x', '2,2'], { cols: 3, rows: 3 })).toEqual(['1,1', '2,2']);
  });

  it('counts the panels that are still present', () => {
    expect(countActivePanels({ ...grid, removedPanels: ['1,1', '2,2', '9,9'] })).toBe(10);
  });
});

describe('hasSameGeometry', () => {
  const base = { id: 'a', cols: 4, rows: 3, panelResX: 100, panelResY: 200, physicalWidthMm: 500, physicalHeightMm: 500 };

  it('is true for equal layouts and false when the grid, panel or screen differs', () => {
    expect(hasSameGeometry(base, { ...base })).toBe(true);
    expect(hasSameGeometry(base, { ...base, cols: 5 })).toBe(false);
    expect(hasSameGeometry(base, { ...base, rows: 2 })).toBe(false);
    expect(hasSameGeometry(base, { ...base, panelResX: 120 })).toBe(false);
    expect(hasSameGeometry(base, { ...base, physicalHeightMm: 600 })).toBe(false);
    expect(hasSameGeometry(base, { ...base, id: 'b' })).toBe(false);
  });
});

describe('getPanelAtPoint', () => {
  const geometry = { cols: 4, rows: 3, panelWidth: 100, panelHeight: 200 };

  it('maps pixels to 1-based row and column', () => {
    expect(getPanelAtPoint(0, 0, geometry)).toEqual({ row: 1, col: 1 });
    expect(getPanelAtPoint(399, 599, geometry)).toEqual({ row: 3, col: 4 });
    expect(getPanelAtPoint(150, 250, geometry)).toEqual({ row: 2, col: 2 });
  });

  it('returns null outside the screen', () => {
    expect(getPanelAtPoint(-1, 10, geometry)).toBeNull();
    expect(getPanelAtPoint(400, 10, geometry)).toBeNull();
    expect(getPanelAtPoint(10, 600, geometry)).toBeNull();
  });
});
