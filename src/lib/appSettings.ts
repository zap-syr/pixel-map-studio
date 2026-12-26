/**
 * The settings of the app (pure): what is kept on the computer and never goes into a project file. Stored data is
 * read field by field, and whatever does not fit falls back to the default without a word.
 */
import type { CablingDefaults } from '../types/cabling';
import { PATTERN_ELEMENT_KEYS, type PatternConfig } from '../types/pattern';
import { parseCablingDefaults } from './cabling/file';
import { factoryCablingDefaults } from './cabling/newProject';
import { createDefaultPattern } from './defaults';
import { isObject, isThemeKey, readCustomLogo, readNumber, type Json } from './fileFields';
import { DEFAULT_PDF_NAME, DEFAULT_PNG_NAME, PDF_FIELDS, PNG_FIELDS, templateError } from './nameTemplate';
import { MAX_GRID, MAX_PANEL_MM, MAX_PANEL_RES } from './projectFile';
import { DEFAULT_UNITS, type Units } from './units';

export const SETTINGS_VERSION = 1;

/** What a plain scroll does over a viewport: by the device, or always one of the two. Ctrl and pinch zoom in all. */
export type ScrollMode = 'auto' | 'zoom' | 'pan';

/** What a screen made by Add screen or New project starts with. */
export type ScreenDefaults = Omit<PatternConfig, 'id' | 'screenName' | 'removedPanels'>;

export interface AppSettings {
  scroll: ScrollMode;
  /** Whether screens snap while dragged; Alt does the opposite. */
  snapping: boolean;
  /** How lengths and weights are shown, typed and printed on this computer; projects stay metric. */
  units: Units;
  screen: ScreenDefaults;
  /** For new projects only: a file keeps its own, and nothing that is read falls back to these. */
  cabling: CablingDefaults;
  pngName: string;
  pdfName: string;
}

/** A screen as screen defaults: without what belongs to the screen itself. */
export function screenDefaultsFrom(pattern: PatternConfig | ScreenDefaults): ScreenDefaults {
  const defaults: Partial<PatternConfig> = { ...pattern };
  delete defaults.id;
  delete defaults.screenName;
  delete defaults.removedPanels;
  if (!defaults.customLogoUrl) {
    delete defaults.customLogoUrl;
    delete defaults.customLogoName;
  } else if (!defaults.customLogoName) delete defaults.customLogoName;
  return defaults as ScreenDefaults;
}

export const factoryScreenDefaults = (): ScreenDefaults => screenDefaultsFrom(createDefaultPattern());

/** The defaults taken from a screen, as a change: a screen with the app logo takes an uploaded one away. */
export const takenFrom = (pattern: PatternConfig): Partial<ScreenDefaults> => ({
  customLogoUrl: undefined,
  customLogoName: undefined,
  ...screenDefaultsFrom(pattern),
});

/** The same defaults with no word about the logo: as a change they leave the logo as it is. */
export function withoutLogo(defaults: ScreenDefaults): Partial<ScreenDefaults> {
  const rest: Partial<ScreenDefaults> = { ...defaults };
  delete rest.customLogoUrl;
  delete rest.customLogoName;
  return rest;
}

export function createDefaultSettings(): AppSettings {
  return {
    scroll: 'auto',
    snapping: true,
    units: DEFAULT_UNITS,
    screen: factoryScreenDefaults(),
    cabling: factoryCablingDefaults(),
    pngName: DEFAULT_PNG_NAME,
    pdfName: DEFAULT_PDF_NAME,
  };
}

/** Whether the two differ in nothing but the logo, which Reset section does not take away. */
export function sameScreenValues(a: ScreenDefaults, b: ScreenDefaults): boolean {
  const skipped = new Set(['customLogoUrl', 'customLogoName']);
  return (Object.keys(a) as (keyof ScreenDefaults)[]).every((key) => skipped.has(key) || a[key] === b[key]);
}

function parseScreen(raw: unknown): ScreenDefaults {
  const base = factoryScreenDefaults();
  if (!isObject(raw)) return base;
  const num = (key: keyof ScreenDefaults, min: number, max: number, integer: boolean): number =>
    readNumber(raw[key], min, max, integer) ?? (base[key] as number);
  const screen: ScreenDefaults = {
    ...base,
    cols: num('cols', 1, MAX_GRID, true),
    rows: num('rows', 1, MAX_GRID, true),
    panelResX: num('panelResX', 1, MAX_PANEL_RES, true),
    panelResY: num('panelResY', 1, MAX_PANEL_RES, true),
    physicalWidthMm: num('physicalWidthMm', 0.001, MAX_PANEL_MM, false),
    physicalHeightMm: num('physicalHeightMm', 0.001, MAX_PANEL_MM, false),
    colorTheme: isThemeKey(raw.colorTheme) ? raw.colorTheme : base.colorTheme,
  };
  for (const key of PATTERN_ELEMENT_KEYS) {
    const value = raw[key];
    if (typeof value === 'boolean') screen[key] = value;
  }
  return { ...screen, ...readCustomLogo(raw, []) };
}

const readTemplate = (value: unknown, fields: readonly string[], fallback: string): string =>
  typeof value === 'string' && templateError(value, fields) === null ? value : fallback;

export function parseSettings(raw: unknown): AppSettings {
  const base = createDefaultSettings();
  const stored: Json = isObject(raw) ? raw : {};
  return {
    scroll: stored.scroll === 'zoom' || stored.scroll === 'pan' ? stored.scroll : base.scroll,
    snapping: typeof stored.snapping === 'boolean' ? stored.snapping : base.snapping,
    units: stored.units === 'imperial' ? 'imperial' : base.units,
    screen: parseScreen(stored.screen),
    cabling: parseCablingDefaults(stored.cabling),
    pngName: readTemplate(stored.pngName, PNG_FIELDS, base.pngName),
    pdfName: readTemplate(stored.pdfName, PDF_FIELDS, base.pdfName),
  };
}

/** Whether a drag snaps: the setting, turned over while Alt is held. */
export const isSnapping = (snapping: boolean, altKey: boolean): boolean => snapping !== altKey;
