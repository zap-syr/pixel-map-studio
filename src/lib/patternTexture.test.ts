import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import { preloadPatternLogos } from './logoImage';
import { createTextureCache, textureKey } from './patternTexture';

describe('texture cache', () => {
  const screens = Array.from({ length: 100 }, (_, i) => createDefaultPattern({ id: `s${i}`, screenName: `S${i}` }));
  /** A cache that keeps 4 earlier textures and counts what it draws. */
  const counting = () => {
    const drawn: string[] = [];
    const cache = createTextureCache((p) => (drawn.push(p.screenName), { name: p.screenName }), 4);
    return { cache, drawn };
  };

  it('draws every screen once, however many there are', () => {
    const { cache, drawn } = counting();
    const first = screens.map(cache.get);
    expect(screens.map(cache.get)).toEqual(first);
    expect(drawn).toHaveLength(100);
  });

  it('draws only the screen that changed, and nothing when the change is undone', () => {
    const { cache, drawn } = counting();
    screens.forEach(cache.get);
    drawn.length = 0;
    const edited = screens.map((p, i) => (i === 0 ? { ...p, screenName: 'Edited' } : p));
    edited.forEach(cache.get);
    screens.forEach(cache.get);
    edited.forEach(cache.get);
    expect(drawn).toEqual(['Edited']);
  });

  it('lets go of removed screens, except for the latest few', () => {
    const { cache, drawn } = counting();
    screens.forEach(cache.get);
    drawn.length = 0;
    cache.keep([]);
    screens.slice(-4).forEach(cache.get);
    expect(drawn).toEqual([]);
    screens.slice(0, 10).forEach(cache.get);
    expect(drawn).toHaveLength(10);
  });
});

describe('texture cache key', () => {
  const base = createDefaultPattern({ id: 'a' });

  it('ignores fields that do not affect the drawing', () => {
    expect(textureKey({ ...base, id: 'other' })).toBe(textureKey(base));
  });

  it('changes with every drawing-relevant field', () => {
    const changes: Array<Partial<typeof base>> = [
      { screenName: 'X' },
      { cols: 3 },
      { rows: 3 },
      { panelResX: 100 },
      { panelResY: 100 },
      { physicalWidthMm: 1000 },
      { physicalHeightMm: 1000 },
      { colorTheme: 'red' },
      { removedPanels: ['1,1'] },
      { showDiagonals: false },
      { showCornerCircles: false },
      { showCenterCircle: false },
      { showPanelNumbers: false },
      { showScreenName: false },
      { showColorBars: false },
      { showLogo: false },
    ];
    const keys = new Set([textureKey(base)]);
    for (const change of changes) keys.add(textureKey({ ...base, ...change }));
    expect(keys.size).toBe(changes.length + 1);
  });

  it('includes the custom logo and changes once it has been decoded (or failed)', async () => {
    // There is no Image in the test environment, so decoding ends as "failed": a state change is enough
    const withLogo = { ...base, customLogoUrl: 'data:image/png;base64,QUJD' };
    const loading = textureKey(withLogo);
    expect(loading).not.toBe(textureKey(base));
    await preloadPatternLogos([withLogo]);
    expect(textureKey(withLogo)).not.toBe(loading);
  });

  it('does not depend on the custom logo while the logo is off', () => {
    const url = 'data:image/png;base64,AAAA';
    expect(textureKey({ ...base, showLogo: false, customLogoUrl: url })).toBe(textureKey({ ...base, showLogo: false }));
  });
});
