import { describe, expect, it } from 'vitest';
import { HEADER_MENU_WIDTH, fitFrameHeader, type HeaderWidths } from './header';

const plain: HeaderWidths = { name: 44, shortName: 44, size: 78, sizeAndRate: 119, flag: 0 };
const flagged: HeaderWidths = { ...plain, flag: 44 };
const long: HeaderWidths = { ...plain, name: 190 };

describe('the header of an output frame', () => {
  it('drops the refresh rate first, then the word of the flag, then the size', () => {
    const shown = (frame: number) => {
      const fit = fitFrameHeader(frame, 0, flagged);
      return `${fit.size ?? '-'} ${fit.flag ?? '-'}`;
    };
    expect([263, 262, 222, 221, 168, 167, 134, 133, 84, 83].map(shown)).toEqual([
      'rate text',
      'size text',
      'size text',
      'size icon',
      'size icon',
      '- text',
      '- text',
      '- icon',
      '- icon',
      '- -',
    ]);
  });

  it('shows the size only when it fits whole beside a whole name', () => {
    expect(fitFrameHeader(152, 0, plain)).toEqual({ width: 152, gap: 6, size: 'size', flag: null, menu: 'beside' });
    expect(fitFrameHeader(147, 0, plain).size).toBeNull();
  });

  it('decides alike for every short name of a map', () => {
    for (let frame = 74; frame <= 300; frame++) {
      expect(fitFrameHeader(frame, 0, { ...plain, name: 36 }).size).toBe(fitFrameHeader(frame, 0, plain).size);
    }
  });

  it('shrinks only a long name, and no further than a short one', () => {
    // The long name is cut to keep the size, but the rate goes before the name is
    expect(fitFrameHeader(300, 0, long).size).toBe('size');
    expect(fitFrameHeader(200, 0, long).size).toBe('size');
    expect(fitFrameHeader(341, 0, long).size).toBe('rate');
    expect(fitFrameHeader(140, 0, long).size).toBeNull();
  });

  it('never needs more than it has with the name at its smallest', () => {
    for (const widths of [plain, flagged, long, { ...long, flag: 44 }]) {
      for (let frame = 64; frame <= 400; frame++) {
        const fit = fitFrameHeader(frame, 0, widths);
        const size = fit.size === 'rate' ? widths.sizeAndRate : fit.size === 'size' ? widths.size : 0;
        const flag = fit.flag === 'text' ? 20 + widths.flag : fit.flag === 'icon' ? 14 : 0;
        const parts = [widths.shortName, size, flag].filter((part) => part > 0);
        const used = parts.reduce((sum, part) => sum + part, (parts.length - 1) * fit.gap + HEADER_MENU_WIDTH);
        expect(used).toBeLessThanOrEqual(fit.width);
      }
    }
  });

  it('reaches into the room beside a very narrow frame for a whole name', () => {
    expect(fitFrameHeader(50, 20, plain)).toMatchObject({ width: 64, menu: 'beside' });
    expect(fitFrameHeader(100, 20, plain).width).toBe(100);
  });

  it('lays the menu over a frame that has no room for it beside a whole name', () => {
    expect(fitFrameHeader(50, 8, plain)).toMatchObject({ width: 58, menu: 'over', size: null, flag: null });
  });
});
