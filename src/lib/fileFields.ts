/** Readers of single fields of a project file, shared by the validation of screens and surfaces. */
import type { ColorTheme } from '../types/pattern';
import { THEME_KEYS } from './themes';

export type Json = Record<string, unknown>;
export type IdFactory = () => string;

export const MAX_NAME_LENGTH = 100;
/** About 1.5 MB of base64 text, a little above the 1 MB image upload limit. */
const MAX_LOGO_URL_LENGTH = 1_500_000;

export function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isThemeKey(value: unknown): value is ColorTheme {
  return typeof value === 'string' && (THEME_KEYS as readonly string[]).includes(value);
}

/** A finite number inside [min, max] (rounded when `integer`), otherwise null. */
export function readNumber(value: unknown, min: number, max: number, integer: boolean): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const v = integer ? Math.round(value) : value;
  return v >= min && v <= max ? v : null;
}

export function readString(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.slice(0, MAX_NAME_LENGTH) : fallback;
}

/**
 * A boolean field that older files do not have: missing gives the default silently,
 * a value of the wrong type gives the default and is listed in `reset`.
 */
export function readFlag(raw: Json, key: string, fallback: boolean, reset: string[]): boolean {
  const value = raw[key];
  if (value === undefined) return fallback;
  if (typeof value === 'boolean') return value;
  reset.push(key);
  return fallback;
}

const LOGO_DATA_URL = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/;

/** A PNG or JPEG data URL of a size that fits the logo upload limit (1 MB of image data, base64 inflates by 4/3). */
export function isLogoDataUrl(value: unknown): value is string {
  return typeof value === 'string' && value.length <= MAX_LOGO_URL_LENGTH && LOGO_DATA_URL.test(value);
}

/** The optional custom logo of a screen or surface. */
export function readCustomLogo(raw: Json, reset: string[]): { customLogoUrl?: string; customLogoName?: string } {
  const logo: { customLogoUrl?: string; customLogoName?: string } = {};
  // Missing or null is fine; anything that is not a small PNG/JPEG data URL is dropped
  if (raw.customLogoUrl !== undefined && raw.customLogoUrl !== null) {
    if (isLogoDataUrl(raw.customLogoUrl)) logo.customLogoUrl = raw.customLogoUrl;
    else reset.push('customLogoUrl');
  }
  // The file name only labels the uploaded logo: it is kept for a valid logo and ignored otherwise
  if (raw.customLogoName !== undefined && raw.customLogoName !== null) {
    if (typeof raw.customLogoName !== 'string') reset.push('customLogoName');
    else if (logo.customLogoUrl && raw.customLogoName.trim() !== '') {
      logo.customLogoName = raw.customLogoName.trim().slice(0, MAX_NAME_LENGTH);
    }
  }
  return logo;
}
