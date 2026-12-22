import type { PatternConfig } from '../types/pattern';

/** An already decoded logo image, as far as the drawing code needs it. */
export type LogoImage = HTMLImageElement;

export type LogoImageState = 'loading' | 'ready' | 'failed';

type Loader = (url: string) => Promise<LogoImage | null>;

interface Entry {
  state: LogoImageState;
  image: LogoImage | null;
}

/** More distinct logos than this on screen at once would reload each other endlessly; far above real use. */
const CACHE_LIMIT = 64;

/** Decodes a data URL in the browser; null when it is not a valid image. */
function loadInBrowser(url: string): Promise<LogoImage | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image.naturalWidth > 0 && image.naturalHeight > 0 ? image : null);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** 32-bit FNV-1a, enough to tell logos apart in a cache key. */
function hashString(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Small cache of decoded logo images. Drawing is synchronous, so an image that is not decoded yet is
 * requested (once) and the listeners are told when it is ready; callers then redraw.
 */
export function createLogoImageCache(load: Loader = loadInBrowser) {
  const entries = new Map<string, Entry>();
  const pending = new Map<string, Promise<LogoImage | null>>();
  const keys = new Map<string, string>();
  const listeners = new Set<() => void>();
  let version = 0;

  function notify(): void {
    version++;
    for (const listener of [...listeners]) listener();
  }

  function remember(url: string, entry: Entry): void {
    entries.delete(url);
    entries.set(url, entry);
    while (entries.size > CACHE_LIMIT) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
  }

  /** Starts decoding the image unless it is known or already loading. */
  function request(url: string): Promise<LogoImage | null> {
    const known = entries.get(url);
    if (known && known.state !== 'loading') return Promise.resolve(known.image);
    const running = pending.get(url);
    if (running) return running;

    remember(url, { state: 'loading', image: null });
    const promise = load(url)
      .catch(() => null)
      .then((image) => {
        pending.delete(url);
        remember(url, { state: image ? 'ready' : 'failed', image });
        notify();
        return image;
      });
    pending.set(url, promise);
    return promise;
  }

  return {
    /** The decoded image, or null while it is loading or when it failed (starts loading if unknown). */
    get(url: string): LogoImage | null {
      const entry = entries.get(url);
      if (!entry) {
        void request(url);
        return null;
      }
      return entry.image;
    },
    /** State of the image; unknown images start loading and report `loading`. */
    getState(url: string): LogoImageState {
      const entry = entries.get(url);
      if (!entry) {
        void request(url);
        return 'loading';
      }
      return entry.state;
    },
    /** Resolves when the image is decoded (null if it cannot be decoded). */
    load: request,
    /** Short stable key for a data URL, memoized so large URLs are hashed once. */
    keyOf(url: string): string {
      let key = keys.get(url);
      if (key === undefined) {
        key = `${url.length}:${hashString(url)}`;
        keys.set(url, key);
        while (keys.size > CACHE_LIMIT * 2) {
          const oldest = keys.keys().next().value;
          if (oldest === undefined) break;
          keys.delete(oldest);
        }
      }
      return key;
    },
    /** Changes whenever an image finished loading. */
    getVersion: (): number => version,
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const logoImages = createLogoImageCache();

/** Decoded custom logo of the pattern, or null (no custom logo, still loading, or failed). */
export function getPatternLogoImage(p: Pick<PatternConfig, 'showLogo' | 'customLogoUrl'>): LogoImage | null {
  return p.showLogo && p.customLogoUrl ? logoImages.get(p.customLogoUrl) : null;
}

/** Whether the custom logo of the pattern is still being decoded. */
export function isPatternLogoLoading(p: Pick<PatternConfig, 'showLogo' | 'customLogoUrl'>): boolean {
  return Boolean(p.showLogo && p.customLogoUrl && logoImages.getState(p.customLogoUrl) === 'loading');
}

/** Part of a texture cache key that tells logos (and their loading state) apart. */
export function getPatternLogoKey(p: Pick<PatternConfig, 'showLogo' | 'customLogoUrl'>): string {
  if (!p.showLogo) return 'off';
  if (!p.customLogoUrl) return 'default';
  return `${logoImages.keyOf(p.customLogoUrl)}:${logoImages.getState(p.customLogoUrl)}`;
}

/** Waits until the custom logos of all patterns are decoded; call before an export that draws them. */
export async function preloadPatternLogos(patterns: readonly Pick<PatternConfig, 'showLogo' | 'customLogoUrl'>[]): Promise<void> {
  const urls = new Set<string>();
  for (const p of patterns) if (p.showLogo && p.customLogoUrl) urls.add(p.customLogoUrl);
  await Promise.all([...urls].map((url) => logoImages.load(url)));
}

export const subscribeLogoImages = logoImages.subscribe;
export const getLogoImagesVersion = logoImages.getVersion;
