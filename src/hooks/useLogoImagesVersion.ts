import { useSyncExternalStore } from 'react';
import { getLogoImagesVersion, subscribeLogoImages } from '../lib/logoImage';

/** Changes whenever a custom logo finishes decoding; use it to redraw patterns that show the logo. */
export function useLogoImagesVersion(): number {
  return useSyncExternalStore(subscribeLogoImages, getLogoImagesVersion);
}
