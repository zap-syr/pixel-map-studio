import type { PatternConfig } from '../types/pattern';
import {
  CUSTOM_PRESET,
  getPitchResolution,
  matchPanelPreset,
  matchPitchPreset,
  type Custom,
  type PanelSizeKey,
  type PitchKey,
  type PitchPreset,
} from './presets';

/** Glue between the preset helpers and the Settings form: what the two preset selects show. */

type PresetFields = Pick<PatternConfig, 'physicalWidthMm' | 'physicalHeightMm' | 'panelResX' | 'panelResY'>;

/**
 * Value of the Panel size select. Nothing is stored in the screen: the value is derived from the numbers,
 * except that the user may have picked "Custom" explicitly (to type a size that equals a preset).
 */
export function getPanelSizeValue(p: PresetFields, forceCustom: boolean): PanelSizeKey | Custom {
  return forceCustom ? CUSTOM_PRESET : matchPanelPreset(p);
}

/** Value of the Pixel pitch select (derived like the panel size). */
export function getPitchValue(p: PresetFields, forceCustom: boolean): PitchKey | Custom {
  return forceCustom ? CUSTOM_PRESET : matchPitchPreset(p);
}

/** Panel resolution of a pitch preset at the screen's panel size, as the secondary text of its option. */
export function formatPitchResolution(preset: PitchPreset, p: Pick<PatternConfig, 'physicalWidthMm' | 'physicalHeightMm'>): string {
  const res = getPitchResolution(preset, p.physicalWidthMm, p.physicalHeightMm);
  return `${res.x} x ${res.y} px`;
}

/** Chip next to the "Panel resolution" label: where the numbers come from. */
export function getResolutionHint(pitchValue: PitchKey | Custom): string {
  return pitchValue === CUSTOM_PRESET ? 'Custom' : `Auto - from ${pitchValue}`;
}
