import { describe, expect, it } from 'vitest';
import { FALLBACK_CABLING_COLORS, readCablingColors } from './colors';
import { resolveDataCabling } from './data';
import { drawStage } from './draw';
import {
  SHORT_ROOM, SHORT_STAGE, STAGE_ROOM, fitStage, getCellCenter, getChainShape, getPanelAt, getStageLayout,
  getUnitGroups, isShortStage,
} from './layout';
import { CENTER, CENTER_HOLES, MX40, columns, makeScreen, routed } from './testScreens';
import { getDataChains } from './view';

const layout = getStageLayout(CENTER, false);
const rear = getStageLayout(CENTER, true);

describe('the fit of the stage', () => {
  const limits = { min: 0.05, max: 1 };
  // A fixed seed: the same cases on every run
  let seed = 7;
  const random = (from: number, to: number) => {
    seed = (seed * 48271) % 2147483647;
    return from + (seed % (to - from + 1));
  };
  const cases = Array.from({ length: 300 }, () => ({
    screen: makeScreen('ANY', random(1, 100), random(1, 60), { physicalHeightMm: random(2, 4) * 250 }),
    size: { width: random(700, 2000), height: random(500, 1200) },
    captions: random(60, 200),
  }));

  it('keeps every screen clear of the title, the sides and the block of captions', () => {
    for (const { screen, size, captions } of cases) {
      const grid = getStageLayout(screen, false);
      const view = fitStage(grid, size, captions, limits);
      if (view.scale === limits.min) continue;
      expect(view.x).toBeGreaterThanOrEqual(STAGE_ROOM.side - 0.001);
      expect(view.y).toBeGreaterThanOrEqual(STAGE_ROOM.top - 0.001);
      const below = isShortStage(size) ? SHORT_ROOM.labels + SHORT_ROOM.captions : STAGE_ROOM.labels + captions;
      expect(view.y + grid.height * view.scale).toBeLessThanOrEqual(size.height - below - STAGE_ROOM.toolbar + 0.001);
    }
  });

  it('takes the height of the block of captions only on a stage that is high enough to show all of it', () => {
    const short = { width: 900, height: SHORT_STAGE - 1 };
    const high = { width: 900, height: SHORT_STAGE };
    for (const { screen } of cases) {
      const grid = getStageLayout(screen, false);
      // The switch follows the stage height alone: what the block measures cannot turn it back
      expect(fitStage(grid, short, 300, limits)).toEqual(fitStage(grid, short, SHORT_ROOM.captions, limits));
      expect(fitStage(grid, high, 300, limits).scale).toBeLessThanOrEqual(fitStage(grid, high, 60, limits).scale);
      expect(fitStage(grid, short, 300, limits).scale).toBeGreaterThanOrEqual(fitStage(grid, high, 170, limits).scale);
    }
  });

  // A stage of a 1024 x 640 window
  it('keeps a tall screen readable on a short stage', () => {
    const tall = getStageLayout(makeScreen('SIX', 6, 10), false);
    expect(fitStage(tall, { width: 680, height: 568 }, 170, limits).scale).toBeGreaterThan(0.42);
  });

  // It takes nothing that follows from the view, so a fit cannot change the next one
  it('gives the same view from the front and the rear, however often it is asked', () => {
    for (const { screen, size, captions } of cases) {
      const front = fitStage(getStageLayout(screen, false), size, captions, limits);
      expect(fitStage(getStageLayout(screen, true), size, captions, limits)).toEqual(front);
      expect(fitStage(getStageLayout(screen, false), size, captions, limits)).toEqual(front);
    }
  });
});

describe('stage layout', () => {
  it('finds the panel under a point, mirrored from behind', () => {
    expect(getPanelAt(layout, 1, 1)).toBe('1,1');
    expect(getPanelAt(rear, 1, 1)).toBe('1,18');
    expect(getPanelAt(layout, -1, 1)).toBeNull();
    expect(getPanelAt(layout, layout.width, 1)).toBeNull();
    const center = getCellCenter(rear, '3,5');
    expect(getPanelAt(rear, center.x, center.y)).toBe('3,5');
  });

  it('gives a panel the shape of its size in mm', () => {
    const tall = getStageLayout(makeScreen('TALL', 2, 2, { physicalHeightMm: 1000 }), false);
    expect(tall.cellHeight).toBe(112);
    expect(tall.height).toBe(224);
  });

  it('puts the labels of a snake below the screen', () => {
    const shape = getChainShape(layout, columns(6, [1, 2]), true)!;
    expect([shape.start.side, shape.end!.side]).toEqual(['bottom', 'bottom']);
    expect(shape.start.y).toBeGreaterThan(layout.height);
    expect(shape.arrows).toHaveLength(11);
  });

  it('names the parts of the units where they stand beside or above each other', () => {
    const on = (unit: number, cols: number[]) => ({ unit, panels: columns(6, cols) });
    expect(getUnitGroups(layout, [on(1, [1, 2]), on(2, [3, 4]), on(1, [2])])).toEqual({
      axis: 'columns',
      groups: [{ unit: 1, from: 1, to: 2 }, { unit: 2, from: 3, to: 4 }],
    });
    expect(getUnitGroups(rear, [on(1, [1, 2]), on(2, [3, 4])])!.groups.map((g) => g.unit)).toEqual([2, 1]);
    const rows = [{ unit: 1, panels: ['1,1', '1,18'] }, { unit: 2, panels: ['2,1', '2,18'] }];
    expect(getUnitGroups(layout, rows)?.axis).toBe('rows');
    // Mixed, one unit only, or no units at all
    expect(getUnitGroups(layout, [on(1, [1, 3]), on(2, [2])])).toBeNull();
    expect(getUnitGroups(layout, [on(1, [1]), on(1, [2])])).toBeNull();
    expect(getUnitGroups(layout, [{ panels: ['1,1'] }])).toBeNull();
  });

  it('keeps the two labels of a chain of one panel or a closed loop apart', () => {
    for (const chain of [['6,1'], ['3,3'], ['6,1', '6,2', '6,1']]) {
      const { start, end } = getChainShape(layout, chain, true)!;
      expect([start.x, start.y]).not.toEqual([end!.x, end!.y]);
    }
    expect(getChainShape(layout, [], true)).toBeNull();
  });
});

/** A context that records the texts; every other call does nothing. */
function recorder() {
  const texts: string[] = [];
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, name) => {
      if (name === 'fillText') return (text: string) => texts.push(text);
      if (name === 'measureText') return (text: string) => ({ width: text.length * 7 });
      return () => undefined;
    },
    set: () => true,
  });
  return { ctx, texts };
}

describe('drawStage', () => {
  const size = { width: 1400, height: 700 };
  const draw = (scale: number, screen = CENTER) => {
    const data = resolveDataCabling([screen], routed([screen], MX40));
    const chains = getDataChains(data.screens[0]!, 1);
    const { ctx, texts } = recorder();
    const scene = { screen, chains, unconnected: ['1,1'], picked: 0, drawing: ['2,1'] };
    const view = { x: 20, y: 40, scale };
    const drawn = drawStage(ctx, scene, getStageLayout(screen, false), view, size, FALLBACK_CABLING_COLORS);
    return { ...drawn, texts, chains };
  };

  it('draws the panel labels, the ports and one box for each label', () => {
    const { texts, boxes, chains, hiddenLabels } = draw(1);
    expect(texts).toContain('6,1');
    expect(texts).toContain(chains[0]!.label);
    expect(boxes).toHaveLength(chains.length * 2);
    expect(hiddenLabels).toBe(false);
  });

  it('leaves out the labels that have no room, and says so', () => {
    const { texts, boxes, chains, hiddenLabels } = draw(0.2);
    expect(boxes).toEqual([]);
    expect(texts).not.toContain(chains[0]!.label);
    expect(hiddenLabels).toBe(true);
  });

  it('numbers the edges when panels are small, and draws only what is visible', () => {
    expect(draw(0.3).texts).not.toContain('6,1');
    // Every second column at this size
    expect(draw(0.3).texts).toContain('17');
    expect(draw(20).texts).not.toContain('6,18');
  });

  it('names the length of a jumper over removed panels', () => {
    expect(draw(1, CENTER_HOLES).texts.some((text) => text.endsWith(' m'))).toBe(true);
  });

  it('draws nothing for a view without a scale', () => {
    expect(draw(0).boxes).toEqual([]);
  });
});

describe('cabling colors', () => {
  it('follow the tokens and fall back when one is missing', () => {
    const colors = readCablingColors((name) => (name === '--danger' ? ' #123456 ' : ''));
    expect(colors).toEqual({ ...FALLBACK_CABLING_COLORS, danger: '#123456' });
  });
});
