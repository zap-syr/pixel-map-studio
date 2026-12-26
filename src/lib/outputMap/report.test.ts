import { describe, expect, it } from 'vitest';
import { getOutputDrawPlan, getOutputTable, getSourcePart, getUsedPercent, type Matrix } from './report';
import { IMAG_L, IMAG_R, MAIN, SCREENS, fhd, overviewMap, rotatedMap, screen, slice, uhd } from './testFixtures';

const apply = ([a, b, c, d, e, f]: Matrix, x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];

describe('table of board 6', () => {
  const out = rotatedMap().outputs[0]!;

  it('has the rows of the board', () => {
    expect(getOutputTable(out, SCREENS)).toEqual([
      {
        sliceId: 'l',
        no: 1,
        screen: 'IMAG L',
        source: '0, 0, 800, 1000',
        panels: '4 x 5, columns 1-4, rows 1-5',
        destination: '0, 0, 800, 1000',
        rotation: '0',
      },
      {
        sliceId: 'r',
        no: 2,
        screen: 'IMAG R',
        source: '0, 0, 800, 1000',
        panels: '4 x 5, columns 1-4, rows 1-5',
        destination: '800, 0, 1000, 800',
        rotation: '90 clockwise',
      },
    ]);
  });

  it('uses 77% of the output', () => {
    expect(getUsedPercent(out, SCREENS)).toBe(77);
  });
});

describe('used share', () => {
  it('counts overlaps once and only what is inside', () => {
    const overlapped = fhd(1, [slice('l', IMAG_L), slice('r', IMAG_R)]);
    expect(getUsedPercent(overlapped, SCREENS)).toBe(39);
    const outside = fhd(1, [slice('l', IMAG_L, { x: -400 })]);
    expect(getUsedPercent(outside, SCREENS)).toBe(19);
  });

  it('says 0 and 100 only when it is so', () => {
    expect(getUsedPercent(fhd(1), SCREENS)).toBe(0);
    const full = screen('F', 1920, 1080, 1);
    expect(getUsedPercent(fhd(1, [slice('a', full)]), [full])).toBe(100);
    expect(getUsedPercent(fhd(1, [slice('a', full, { x: 1 })]), [full])).toBe(99);
    const dot = screen('D', 1, 1, 1);
    expect(getUsedPercent(fhd(1, [slice('a', dot)]), [dot])).toBe(1);
  });
});

describe('getOutputDrawPlan', () => {
  it('draws the second half of MAIN from its own place in the pattern', () => {
    const plan = getOutputDrawPlan(overviewMap().outputs[1]!, SCREENS);
    expect(plan).toMatchObject({ width: 3840, height: 2160 });
    expect(plan.items[0]).toMatchObject({
      patternId: 'MAIN',
      source: { x: 3840, y: 0, width: 3840, height: 1920 },
      destination: { x: 0, y: 0, width: 3840, height: 1920 },
      matrix: [1, 0, 0, 1, -3840, 0],
    });
  });

  it('maps the source exactly onto the destination at every rotation', () => {
    const odd = screen('odd', 9, 7, 3, { panelResY: 5 });
    for (const rotation of [0, 90, 180, 270] as const) {
      const out = uhd(1, [slice('a', odd, { col: 2, row: 3, cols: 5, rows: 3, x: 11, y: 23, rotation })]);
      const [item] = getOutputDrawPlan(out, [odd]).items;
      const { source, destination, matrix } = item!;
      const [ax, ay] = apply(matrix, source.x, source.y);
      const [bx, by] = apply(matrix, source.x + source.width, source.y + source.height);
      expect({
        x: Math.min(ax!, bx!),
        y: Math.min(ay!, by!),
        width: Math.abs(bx! - ax!),
        height: Math.abs(by! - ay!),
      }).toEqual(destination);
    }
  });

  it('finds the part of the screen that lands on a part of the output, at every rotation', () => {
    const odd = screen('odd', 9, 7, 3, { panelResY: 5 });
    for (const rotation of [0, 90, 180, 270] as const) {
      const out = uhd(1, [slice('a', odd, { col: 2, row: 3, cols: 5, rows: 3, x: 11, y: 23, rotation })]);
      const [item] = getOutputDrawPlan(out, [odd]).items;
      expect(getSourcePart(item!, item!.destination)).toEqual(item!.source);
      // The top left 4 x 2 px of the destination, mapped back and forth again
      const corner = { x: item!.destination.x, y: item!.destination.y, width: 4, height: 2 };
      const part = getSourcePart(item!, corner);
      expect(part.width * part.height).toBe(8);
      const [ax, ay] = apply(item!.matrix, part.x, part.y);
      const [bx, by] = apply(item!.matrix, part.x + part.width, part.y + part.height);
      expect([Math.min(ax!, bx!), Math.min(ay!, by!)]).toEqual([corner.x, corner.y]);
    }
  });

  it('turns the screen top to the right at 90 degrees clockwise', () => {
    const [, turned] = getOutputDrawPlan(rotatedMap().outputs[0]!, SCREENS).items;
    // Top-left of the screen lands at the top-right of the destination
    expect(apply(turned!.matrix, 0, 0)).toEqual([1800, 0]);
  });

  it('leaves out slices with no panels and keeps the drawing order', () => {
    const out = uhd(1, [slice('gone', MAIN, { col: 50, cols: 1 }), slice('b', MAIN), slice('l', IMAG_L)]);
    expect(getOutputDrawPlan(out, SCREENS).items.map((i) => i.sliceId)).toEqual(['b', 'l']);
  });
});
