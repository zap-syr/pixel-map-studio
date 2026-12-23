import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import { drawPattern } from './drawPattern';
import { findLogoPanel, getCornerNumberPosition, getPanelMarkBox, getPanelMarkHeight, shrinkClear } from './logoPanel';
import { recordingContext } from './testCanvas';
import type { PatternConfig } from '../types/pattern';

const screen = (overrides: Partial<PatternConfig> = {}) =>
  createDefaultPattern({ panelResX: 192, panelResY: 192, ...overrides });

/**
 * The panel the drawing gives the logo, as "row,col" like the labels, or null. It is the one whose number is
 * written last, in the corner. The recording context measures every character as 10 px.
 */
function placed(overrides: Partial<PatternConfig>, options: Parameters<typeof drawPattern>[2] = {}): string | null {
  const rec = recordingContext();
  const p = screen(overrides);
  drawPattern(rec.ctx, p, options);
  if (rec.count('createLinearGradient') < 4) return null;
  const corner = rec.calls.find((c) => {
    if (c.name !== 'fillText' || !/^\d+,\d+$/.test(String(c.args[0]))) return false;
    const [row, col] = String(c.args[0]).split(',').map(Number) as [number, number];
    return (['tl', 'tr', 'bl', 'br'] as const).some((at) => {
      const { x, y } = getCornerNumberPosition(p, { row: row - 1, col: col - 1 }, at);
      return c.args[1] === x && c.args[2] === y;
    });
  });
  return corner ? String(corner.args[0]) : null;
}

describe('panel of the default logo', () => {
  it('is the first dark panel of the last row left of the corner circle', () => {
    expect(placed({ cols: 20, rows: 10 })).toBe('10,17');
    expect(placed({ cols: 58, rows: 12, panelResX: 168, panelResY: 168 })).toBe('12,55');
    // Odd grid: the only dark panel left of that circle lies in the other bottom circle, so one row up
    expect(placed({ cols: 5, rows: 5 })).toBe('4,3');
  });

  it('is the same with and without the corner circles, and with the offset label of the canvas mode', () => {
    expect(placed({ cols: 20, rows: 10, showCornerCircles: false })).toBe('10,17');
    expect(placed({ cols: 20, rows: 10 }, { offsetLabel: 'TL:1680,0' })).toBe('10,17');
  });

  it('goes left, then up, past removed panels', () => {
    expect(placed({ cols: 20, rows: 10, removedPanels: ['10,17'] })).toBe('10,15');
    const lastRow = Array.from({ length: 20 }, (_, i) => `10,${i + 1}`);
    expect(placed({ cols: 20, rows: 10, removedPanels: lastRow })).toBe('9,18');
  });

  it('takes the only panel left when it is dark and clear of the texts', () => {
    const all = (keep: string) => {
      const keys: string[] = [];
      for (let row = 1; row <= 10; row++) for (let col = 1; col <= 20; col++) keys.push(`${row},${col}`);
      return keys.filter((key) => key !== keep);
    };
    expect(placed({ cols: 20, rows: 10, removedPanels: all('1,20') })).toBe('1,20');
    // A light panel and the one behind the screen name
    expect(placed({ cols: 20, rows: 10, removedPanels: all('1,1') })).toBeNull();
    expect(placed({ cols: 20, rows: 10, removedPanels: all('5,10') })).toBeNull();
    expect(placed({ cols: 20, rows: 10, removedPanels: all('none') })).toBeNull();
  });

  it('finds room on one column and one row', () => {
    // The bottom panel of the column lies in the two bottom circles
    expect(placed({ cols: 1, rows: 10 })).toBe('8,1');
    expect(placed({ cols: 10, rows: 1 })).toBe('1,8');
  });

  it('gives no logo rather than one over the name or the bars', () => {
    expect(placed({ cols: 1, rows: 1 })).toBeNull();
    expect(placed({ cols: 3, rows: 1 })).toBeNull();
    // With both off the only dark panel of the row is free
    expect(placed({ cols: 3, rows: 1, showScreenName: false, showColorBars: false })).toBe('1,2');
  });

  it('works on tiny and huge screens', () => {
    expect(placed({ cols: 4, rows: 4, panelResX: 8, panelResY: 8 })).toBeNull();
    expect(placed({ cols: 200, rows: 100 })).toBe('100,197');
  });

  it('keeps the place of the real geometry in a preview with other cell proportions', () => {
    const real = screen({ cols: 20, rows: 10, removedPanels: ['10,17'] });
    expect(placed({ cols: 20, rows: 10, panelResY: 96, removedPanels: ['10,17'] }, { logoPlaceFrom: real })).toBe('10,15');
  });
});

describe('mark and number in the panel', () => {
  const p = screen({ cols: 20, rows: 10, panelResX: 384, panelResY: 192 });

  it('centers the mark undistorted, at 54% of the panel height', () => {
    const box = getPanelMarkBox(p, { row: 9, col: 16 });
    expect(box.h).toBeCloseTo(192 * 0.56);
    expect(box.w / box.h).toBeCloseTo(48 / 53.54);
    expect(box.x + box.w / 2).toBeCloseTo(16.5 * 384);
    expect(box.y + box.h / 2).toBeCloseTo(9.54 * 192);
  });

  it('measures the corner of the number from the shorter side', () => {
    const { x, y } = getCornerNumberPosition(p, { row: 1, col: 2 });
    expect(x).toBeCloseTo(768 + 192 * 0.08);
    expect(y).toBeCloseTo(192 + 192 * 0.14);
  });

  it('is held down on screens of few large panels, but not under 30% of the panel', () => {
    const few = screen({ cols: 2, rows: 2 });
    expect(getPanelMarkHeight(few)).toBeCloseTo(192 * 0.3);
    expect(getPanelMarkHeight(few, true)).toBeCloseTo(384 * 0.24 * 0.34);
    // A wall of many panels never needs the floor
    const wall = screen({ cols: 20, rows: 10 });
    expect(getPanelMarkHeight(wall)).toBeCloseTo(192 * 0.56);
    expect(getPanelMarkHeight(wall, true)).toBe(getPanelMarkHeight(wall));
  });

  it('takes the smaller mark before giving up the logo', () => {
    const p = screen({ cols: 2, rows: 2 });
    const none = { radius: 0, centers: [] };
    expect(findLogoPanel(p, [], none)).toEqual({ row: 1, col: 0, small: false, corner: 'tl' });
    // A text just above the middle of the lower panel row that only the larger mark reaches
    const low = getPanelMarkBox(p, { row: 1, col: 0 }, true).y;
    const text = { x: 0, y: 0, w: 384, h: low - 6 };
    expect(findLogoPanel(p, [text], none)).toEqual({ row: 1, col: 0, small: true, corner: 'bl' });
  });

  it('moves the number to the next free corner, and gives the panel up without one', () => {
    const p = screen({ cols: 2, rows: 1 });
    const panel = { row: 0, col: 1 };
    const none = { radius: 0, centers: [] };
    const top = { x: 0, y: 0, w: 384, h: 40 };
    expect(findLogoPanel(p, [], none)?.corner).toBe('tl');
    expect(findLogoPanel(p, [{ x: 192, y: 0, w: 90, h: 40 }], none)?.corner).toBe('tr');
    expect(findLogoPanel(p, [top], none)?.corner).toBe('bl');
    const texts = [top, { x: 192, y: 170, w: 90, h: 22 }];
    expect(findLogoPanel(p, texts, none)).toMatchObject({ ...panel, corner: 'br' });
    expect(findLogoPanel(p, [top, { x: 0, y: 170, w: 384, h: 22 }], none)).toBeNull();
  });

  it('gives no logo on panels too small to hold both', () => {
    const none = { radius: 0, centers: [] };
    expect(findLogoPanel(screen({ cols: 20, rows: 10, panelResX: 17, panelResY: 17 }), [], none)).toBeNull();
    expect(findLogoPanel(screen({ cols: 20, rows: 10, panelResX: 18, panelResY: 18 }), [], none)).not.toBeNull();
  });

  it('shrinks around its middle to clear a text of the preview', () => {
    const mark = getPanelMarkBox(p, { row: 9, col: 16 });
    const text = { x: mark.x - 100, y: mark.y - 100, w: 400, h: 110 };
    const box = shrinkClear(mark, [text])!;
    expect(shrinkClear(mark, [{ x: 0, y: 0, w: 1e5, h: 1e5 }])).toBeNull();
    expect(box.y).toBeGreaterThanOrEqual(text.y + text.h);
    expect(box.x + box.w / 2).toBeCloseTo(mark.x + mark.w / 2);
    expect(box.y + box.h / 2).toBeCloseTo(mark.y + mark.h / 2);
    expect(shrinkClear(mark, [])).toEqual(mark);
  });

  it('is not drawn under 8 px', () => {
    const tiny = screen({ cols: 40, rows: 20, panelResX: 14, panelResY: 14 });
    expect(findLogoPanel(tiny, [], { radius: 0, centers: [] })).toBeNull();
  });
});

describe('number of the logo panel', () => {
  const draw = (overrides: Partial<PatternConfig>, logoImage?: HTMLImageElement) => {
    const rec = recordingContext();
    drawPattern(rec.ctx, screen({ cols: 20, rows: 10, ...overrides }), { logoImage });
    const call = rec.calls.find((c) => c.name === 'fillText' && c.args[0] === '10,17');
    return call ? [call.args[1], call.args[2]] : null;
  };
  const centered = [16.5 * 192, 9.5 * 192];

  it('moves to the corner only when the default mark is drawn there', () => {
    expect(draw({})).toEqual([16 * 192 + 192 * 0.08, 9 * 192 + 192 * 0.14]);
    expect(draw({ showLogo: false })).toEqual(centered);
    const image = { naturalWidth: 400, naturalHeight: 100 } as unknown as HTMLImageElement;
    expect(draw({ customLogoUrl: 'data:image/png;base64,AAAA' }, image)).toEqual(centered);
  });

  it('leaves just the mark when numbers are off', () => {
    expect(draw({ showPanelNumbers: false })).toBeNull();
  });
});
