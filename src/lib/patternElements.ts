import { PATTERN_ELEMENT_KEYS, type PatternConfig, type PatternElementKey } from '../types/pattern';

/** UI-facing helpers for the "Pattern elements" section: labels, mixed states of a batch edit, logo summary. */

export const ELEMENT_LABELS: Record<PatternElementKey, string> = {
  showDiagonals: 'Diagonal lines',
  showCornerCircles: 'Corner circles',
  showCenterCircle: 'Center circle',
  showPanelNumbers: 'Panel numbers',
  showScreenName: 'Screen name',
  showColorBars: 'Color bars',
  showLogo: 'Logo',
};

export type ElementState = 'on' | 'off' | 'mixed';

/** State of one toggle across the screens or surfaces being edited: all on, all off, or a mix. */
export function getElementState<K extends string>(
  targets: readonly Readonly<Record<K, boolean>>[],
  key: K,
): ElementState {
  const on = targets.filter((p) => p[key]).length;
  if (on === 0) return 'off';
  return on === targets.length ? 'on' : 'mixed';
}

/** How many of the element toggles are on for one screen. */
export function countEnabledElements(p: PatternConfig): number {
  return PATTERN_ELEMENT_KEYS.filter((key) => p[key]).length;
}

/**
 * What the element switches edit (screens or surfaces): the whole multi-selection, or just the active item.
 * Items come back in list order, the active one alone when fewer than two are selected.
 */
export function getBatchTargets<T extends { id: string }>(
  items: readonly T[],
  selectedIds: readonly string[],
  active: T,
): T[] {
  if (selectedIds.length < 2) return [active];
  const ids = new Set(selectedIds);
  const targets = items.filter((p) => ids.has(p.id));
  return targets.length >= 2 ? targets : [active];
}

export interface LogoSummary {
  /** `default`: the app logo, `custom`: one uploaded image on every target, `mixed`: targets differ. */
  kind: 'default' | 'custom' | 'mixed';
  /** Text next to the thumbnail. */
  name: string;
  /** The uploaded image (only for `custom`). */
  url?: string;
}

export const DEFAULT_LOGO_NAME = 'Default app logo';

/** The logo fields that screens and projection surfaces share. */
export type LogoFields = Pick<PatternConfig, 'customLogoUrl' | 'customLogoName'>;

/** What the logo control shows for the screens or surfaces being edited. */
export function summarizeLogo(targets: readonly LogoFields[]): LogoSummary {
  const first = targets[0];
  if (!first) return { kind: 'default', name: DEFAULT_LOGO_NAME };
  const sameLogo = targets.every((p) => p.customLogoUrl === first.customLogoUrl);
  if (!sameLogo) return { kind: 'mixed', name: 'Mixed logos' };
  if (!first.customLogoUrl) return { kind: 'default', name: DEFAULT_LOGO_NAME };
  return { kind: 'custom', name: first.customLogoName?.trim() || 'Custom logo', url: first.customLogoUrl };
}

/** Patch that puts an uploaded logo on a screen. */
export function logoUploadPatch(url: string, fileName: string): Pick<PatternConfig, 'customLogoUrl' | 'customLogoName'> {
  return { customLogoUrl: url, customLogoName: fileName.trim() || undefined };
}

/** Patch that returns a screen to the default logo. */
export const LOGO_RESET_PATCH: Pick<PatternConfig, 'customLogoUrl' | 'customLogoName'> = {
  customLogoUrl: undefined,
  customLogoName: undefined,
};
