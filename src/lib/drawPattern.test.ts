import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import { drawPattern } from './drawPattern';
import { PATTERN_ELEMENT_KEYS, type PatternConfig } from '../types/pattern';

/** A canvas context stand-in that records the calls the drawing code makes. */
function recordingContext() {
  const calls: Array<{ name: string; args: unknown[] }> = [];
  const state: Record<string, unknown> = {};
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (text: string) => ({ width: text.length * 10 });
      if (prop === 'createLinearGradient') return () => gradient;
      return (...args: unknown[]) => {
        calls.push({ name: prop, args });
      };
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  const count = (name: string) => calls.filter((c) => c.name === name).length;
  const texts = () => calls.filter((c) => c.name === 'fillText').map((c) => String(c.args[0]));
  return { ctx, calls, count, texts };
}

function draw(overrides: Partial<PatternConfig>) {
  const rec = recordingContext();
  drawPattern(rec.ctx, createDefaultPattern({ cols: 4, rows: 2, ...overrides }));
  return rec;
}

describe('drawPattern toggles', () => {
  it('draws everything by default', () => {
    const rec = draw({});
    expect(rec.texts()).toEqual(expect.arrayContaining(['1,1', '2,4', 'CENTER', 'PIXELMAP', 'W', '768x384']));
    // Center circle + four corner circles
    expect(rec.count('arc')).toBe(5);
  });

  it('draws nothing optional when every element is off (only the resolution stamp stays)', () => {
    const off = Object.fromEntries(PATTERN_ELEMENT_KEYS.map((key) => [key, false]));
    const rec = draw(off);
    expect(rec.texts()).toEqual(['768x384']);
    expect(rec.count('arc')).toBe(0);
  });

  it('panel numbers follow showPanelNumbers', () => {
    expect(draw({ showPanelNumbers: false }).texts()).not.toContain('1,1');
    expect(draw({ showPanelNumbers: true }).texts()).toContain('1,1');
  });

  it('screen name follows showScreenName and is skipped when blank', () => {
    expect(draw({ showScreenName: false }).texts()).not.toContain('CENTER');
    expect(draw({ screenName: '   ' }).texts()).not.toContain('   ');
  });

  it('circles follow their own toggles', () => {
    expect(draw({ showCenterCircle: false }).count('arc')).toBe(4);
    expect(draw({ showCornerCircles: false }).count('arc')).toBe(1);
  });

  it('diagonals follow showDiagonals (two lines in one path)', () => {
    const on = draw({ showCornerCircles: false, showCenterCircle: false });
    const off = draw({ showCornerCircles: false, showCenterCircle: false, showDiagonals: false });
    expect(on.count('lineTo') - off.count('lineTo')).toBe(2);
  });

  it('color bars follow showColorBars', () => {
    expect(draw({}).texts()).toContain('50%');
    expect(draw({ showColorBars: false }).texts()).not.toContain('50%');
  });

  it('logo follows showLogo', () => {
    expect(draw({}).texts()).toContain('PIXELMAP');
    expect(draw({ showLogo: false }).texts()).not.toContain('PIXELMAP');
  });

  it('draws the custom image instead of the default emblem when it is given', () => {
    const rec = recordingContext();
    const image = { naturalWidth: 400, naturalHeight: 100 } as unknown as HTMLImageElement;
    drawPattern(rec.ctx, createDefaultPattern({ cols: 4, rows: 2, customLogoUrl: 'data:image/png;base64,AAAA' }), {
      logoImage: image,
    });
    expect(rec.count('drawImage')).toBe(1);
    expect(rec.texts()).not.toContain('PIXELMAP');
  });

  it('every combination of toggles draws without throwing', () => {
    const keys = PATTERN_ELEMENT_KEYS;
    for (let mask = 0; mask < 1 << keys.length; mask++) {
      const overrides = Object.fromEntries(keys.map((key, i) => [key, (mask & (1 << i)) !== 0]));
      expect(() => draw({ ...overrides, removedPanels: ['1,2'] })).not.toThrow();
    }
  });
});
