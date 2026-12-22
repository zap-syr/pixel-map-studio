import { describe, expect, it, vi } from 'vitest';
import { createLogoImageCache, type LogoImage } from './logoImage';

const fakeImage = { naturalWidth: 10, naturalHeight: 5 } as unknown as LogoImage;

/** A loader whose promises are resolved by the test. */
function manualLoader() {
  const resolvers = new Map<string, (image: LogoImage | null) => void>();
  const load = vi.fn(
    (url: string) =>
      new Promise<LogoImage | null>((resolve) => {
        resolvers.set(url, resolve);
      }),
  );
  return { load, finish: (url: string, image: LogoImage | null) => resolvers.get(url)?.(image) };
}

describe('logo image cache', () => {
  it('reports loading, then the decoded image, and notifies listeners', async () => {
    const loader = manualLoader();
    const cache = createLogoImageCache(loader.load);
    const listener = vi.fn();
    cache.subscribe(listener);

    expect(cache.get('a')).toBeNull();
    expect(cache.getState('a')).toBe('loading');
    const before = cache.getVersion();

    loader.finish('a', fakeImage);
    await cache.load('a');

    expect(cache.get('a')).toBe(fakeImage);
    expect(cache.getState('a')).toBe('ready');
    expect(cache.getVersion()).toBe(before + 1);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('decodes each image once, however often it is asked for', async () => {
    const loader = manualLoader();
    const cache = createLogoImageCache(loader.load);
    cache.get('a');
    cache.getState('a');
    const waiting = cache.load('a');
    loader.finish('a', fakeImage);
    await waiting;
    cache.get('a');
    await cache.load('a');
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('marks images that cannot be decoded as failed, without retrying', async () => {
    const loader = manualLoader();
    const cache = createLogoImageCache(loader.load);
    const waiting = cache.load('bad');
    loader.finish('bad', null);
    expect(await waiting).toBeNull();
    expect(cache.getState('bad')).toBe('failed');
    expect(cache.get('bad')).toBeNull();
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('treats a throwing loader as a failed image', async () => {
    const cache = createLogoImageCache(() => Promise.reject(new Error('boom')));
    expect(await cache.load('x')).toBeNull();
    expect(cache.getState('x')).toBe('failed');
  });

  it('stops notifying after unsubscribe', async () => {
    const loader = manualLoader();
    const cache = createLogoImageCache(loader.load);
    const listener = vi.fn();
    const off = cache.subscribe(listener);
    off();
    const waiting = cache.load('a');
    loader.finish('a', fakeImage);
    await waiting;
    expect(listener).not.toHaveBeenCalled();
  });

  it('gives stable short keys that tell logos apart', () => {
    const cache = createLogoImageCache(() => Promise.resolve(null));
    const a = `data:image/png;base64,${'A'.repeat(1000)}`;
    const b = `data:image/png;base64,${'A'.repeat(999)}B`;
    expect(cache.keyOf(a)).toBe(cache.keyOf(a));
    expect(cache.keyOf(a)).not.toBe(cache.keyOf(b));
    expect(cache.keyOf(a).length).toBeLessThan(30);
  });
});
