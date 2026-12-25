import { describe, expect, it } from 'vitest';
import type { RouteDirection, RoutePattern, StartCorner } from '../../types/cabling';
import { getCapacity } from './controllers';
import { autoRouteData, fitsPort } from './data';
import { createControllerSetup, createRouteSettings } from './defaults';
import { findJumpers, getExtent, getPresentPanels } from './grid';
import { autoRoute, getRouteLines } from './route';
import { columns, makeScreen, MX40 } from './testScreens';

const atMost = (panels: number) => (extent: { count: number }) => extent.count <= panels;

describe('getRouteLines', () => {
  const grid = { cols: 3, rows: 2, removedPanels: [] };

  it('orders columns and panels from the start corner', () => {
    expect(getRouteLines(grid, createRouteSettings())).toEqual([['2,1', '1,1'], ['2,2', '1,2'], ['2,3', '1,3']]);
    expect(getRouteLines(grid, createRouteSettings({ corner: 'top-right' }))).toEqual([
      ['1,3', '2,3'], ['1,2', '2,2'], ['1,1', '2,1'],
    ]);
  });

  it('orders rows from the start corner', () => {
    const settings = createRouteSettings({ direction: 'rows', corner: 'bottom-right' });
    expect(getRouteLines(grid, settings)).toEqual([['2,3', '2,2', '2,1'], ['1,3', '1,2', '1,1']]);
  });

  it('leaves out holes and empty lines', () => {
    const holes = { cols: 3, rows: 2, removedPanels: ['1,1', '1,2', '2,2'] };
    expect(getRouteLines(holes, createRouteSettings())).toEqual([['2,1'], ['2,3', '1,3']]);
  });
});

describe('autoRoute', () => {
  it('keeps whole columns, every chain starting on the start side', () => {
    const chains = autoRoute({ cols: 4, rows: 3, removedPanels: [] }, createRouteSettings(), atMost(7));
    expect(chains).toEqual([columns(3, [1, 2]), columns(3, [3, 4])]);
  });

  it('runs every column the same way on request', () => {
    const chains = autoRoute({ cols: 2, rows: 2, removedPanels: [] }, createRouteSettings({ pattern: 'same' }), atMost(4));
    expect(chains).toEqual([['2,1', '1,1', '2,2', '1,2']]);
  });

  it('splits a column longer than a chain and keeps the pieces to themselves', () => {
    const chains = autoRoute({ cols: 2, rows: 5, removedPanels: [] }, createRouteSettings(), atMost(3));
    expect(chains).toEqual([['5,1', '4,1', '3,1'], ['2,1', '1,1'], ['5,2', '4,2', '3,2'], ['2,2', '1,2']]);
  });

  it('fills every chain to its limit when columns may be shared', () => {
    const chains = autoRoute({ cols: 3, rows: 3, removedPanels: [] }, createRouteSettings({ keepWhole: false }), atMost(4));
    expect(chains).toEqual([['3,1', '2,1', '1,1', '1,2'], ['2,2', '3,2', '3,3', '2,3'], ['1,3']]);
  });

  it('handles 1 x 1, one row, only holes and a panel no chain can hold', () => {
    const one = { cols: 1, rows: 1, removedPanels: [] };
    expect(autoRoute(one, createRouteSettings(), atMost(5))).toEqual([['1,1']]);
    expect(autoRoute(one, createRouteSettings(), atMost(0))).toBeNull();
    expect(autoRoute({ cols: 4, rows: 1, removedPanels: [] }, createRouteSettings(), atMost(3))).toEqual([
      ['1,1', '1,2', '1,3'], ['1,4'],
    ]);
    expect(autoRoute({ cols: 2, rows: 1, removedPanels: ['1,1', '1,2'] }, createRouteSettings(), atMost(3))).toEqual([]);
  });

  it('jumps across a screen cut in two by holes', () => {
    const cut = { cols: 3, rows: 2, removedPanels: ['1,2', '2,2'], physicalWidthMm: 500, physicalHeightMm: 500 };
    const chains = autoRoute(cut, createRouteSettings(), atMost(10))!;
    expect(chains).toEqual([['2,1', '1,1', '1,3', '2,3']]);
    expect(findJumpers(chains[0]!, cut)).toEqual([{ from: '1,1', to: '1,3', lengthMm: 1000, crossesGap: true }]);
  });

  it('counts the rectangle around a chain for controllers that do', () => {
    const screen = makeScreen('S', 6, 4, { removedPanels: ['1,2', '2,2', '1,3', '2,3'] });
    const legacy = getCapacity(createControllerSetup({ family: 'novastar-legacy', portPx: 8 * 192 * 192 })).capacity!;
    for (const chain of autoRouteData(screen, createRouteSettings(), legacy)!) {
      const extent = getExtent(chain);
      expect(fitsPort(extent, screen, legacy)).toBe(true);
    }
  });

  it('puts every present panel in exactly one chain within the limit, for all settings', () => {
    let seed = 7;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const directions: RouteDirection[] = ['columns', 'rows'];
    const patterns: RoutePattern[] = ['snake', 'same'];
    const corners: StartCorner[] = ['bottom-left', 'bottom-right', 'top-left', 'top-right'];

    for (let run = 0; run < 40; run++) {
      const cols = 1 + Math.floor(random() * 14);
      const rows = 1 + Math.floor(random() * 14);
      const base = makeScreen('S', cols, rows);
      const screen = { ...base, removedPanels: [...getPresentPanels(base)].filter(() => random() < 0.25) };
      const controller = createControllerSetup({
        family: 'custom',
        portPx: (1 + Math.floor(random() * 20)) * 192 * 192,
        custom: { ports: 8, totalPx: null, countsRectangle: run % 2 === 0 },
      });
      const capacity = getCapacity(controller).capacity!;
      const present = [...getPresentPanels(screen)].sort();
      for (const direction of directions) {
        for (const pattern of patterns) {
          for (const corner of corners) {
            for (const keepWhole of [true, false]) {
              const chains = autoRouteData(screen, { direction, pattern, corner, keepWhole }, capacity)!;
              expect(chains.flat().sort()).toEqual(present);
              for (const chain of chains) {
                expect(chain.length).toBeGreaterThan(0);
                expect(fitsPort(getExtent(chain), screen, capacity)).toBe(true);
              }
            }
          }
        }
      }
    }
  });

  it('routes 100 x 60 panels quickly, also into one huge chain', () => {
    const screen = makeScreen('BIG', 100, 60, { removedPanels: ['5,5', '30,40'] });
    const capacity = getCapacity(MX40).capacity!;
    const huge = getCapacity(createControllerSetup({ family: 'custom', portPx: 1e12 })).capacity!;
    const start = performance.now();
    autoRouteData(screen, createRouteSettings(), capacity);
    autoRouteData(screen, createRouteSettings({ keepWhole: false }), capacity);
    expect(autoRouteData(screen, createRouteSettings(), huge)).toHaveLength(1);
    // A few ms on a desktop; generous so a loaded test run does not fail
    expect(performance.now() - start).toBeLessThan(500);
  });
});
