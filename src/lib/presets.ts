import type { PatternConfig } from '../types/pattern';

/** Fields of a pattern that the presets read. */
type PresetFields = Pick<PatternConfig, 'physicalWidthMm' | 'physicalHeightMm' | 'panelResX' | 'panelResY'>;

/** What a preset changes; passed to the `update` action. */
export type PresetPatch = Pick<Partial<PatternConfig>, 'physicalWidthMm' | 'physicalHeightMm' | 'panelResX' | 'panelResY'>;

export const CUSTOM_PRESET = 'custom';
export type Custom = typeof CUSTOM_PRESET;

// ---------- Panel size ----------

export type PanelSizeKey = '500x500' | '500x1000' | '1000x500';

export interface PanelSizePreset {
  key: PanelSizeKey;
  label: string;
  widthMm: number;
  heightMm: number;
}

export const PANEL_SIZE_PRESETS: readonly PanelSizePreset[] = [
  { key: '500x500', label: '500 x 500 mm', widthMm: 500, heightMm: 500 },
  { key: '500x1000', label: '500 x 1000 mm', widthMm: 500, heightMm: 1000 },
  { key: '1000x500', label: '1000 x 500 mm', widthMm: 1000, heightMm: 500 },
];

// ---------- Pixel pitch ----------

export type PitchKey =
  | 'P0.93'
  | 'P1.25'
  | 'P1.56'
  | 'P1.95'
  | 'P2.5'
  | 'P2.6'
  | 'P2.84'
  | 'P2.97'
  | 'P3.91'
  | 'P4.81'
  | 'P5.9';

export interface PitchPreset {
  key: PitchKey;
  label: string;
  /** Exact pitch, mm. */
  pitchMm: number;
  /** Panel resolution [x, y] for every standard panel size. */
  resolution: Record<PanelSizeKey, readonly [number, number]>;
}

/** Pixel pitch to panel resolution lookup (design-research.md section 2.2). */
export const PITCH_PRESETS: readonly PitchPreset[] = [
  { key: 'P0.93', label: 'P0.93', pitchMm: 0.9375, resolution: { '500x500': [533, 533], '500x1000': [533, 1067], '1000x500': [1067, 533] } },
  { key: 'P1.25', label: 'P1.25', pitchMm: 1.25, resolution: { '500x500': [400, 400], '500x1000': [400, 800], '1000x500': [800, 400] } },
  { key: 'P1.56', label: 'P1.56', pitchMm: 1.5625, resolution: { '500x500': [320, 320], '500x1000': [320, 640], '1000x500': [640, 320] } },
  { key: 'P1.95', label: 'P1.95', pitchMm: 1.9531, resolution: { '500x500': [256, 256], '500x1000': [256, 512], '1000x500': [512, 256] } },
  { key: 'P2.5', label: 'P2.5', pitchMm: 2.5, resolution: { '500x500': [200, 200], '500x1000': [200, 400], '1000x500': [400, 200] } },
  { key: 'P2.6', label: 'P2.6', pitchMm: 2.6042, resolution: { '500x500': [192, 192], '500x1000': [192, 384], '1000x500': [384, 192] } },
  { key: 'P2.84', label: 'P2.84', pitchMm: 2.8409, resolution: { '500x500': [176, 176], '500x1000': [176, 352], '1000x500': [352, 176] } },
  { key: 'P2.97', label: 'P2.97', pitchMm: 2.9762, resolution: { '500x500': [168, 168], '500x1000': [168, 336], '1000x500': [336, 168] } },
  { key: 'P3.91', label: 'P3.91', pitchMm: 3.9063, resolution: { '500x500': [128, 128], '500x1000': [128, 256], '1000x500': [256, 128] } },
  { key: 'P4.81', label: 'P4.81', pitchMm: 4.8077, resolution: { '500x500': [104, 104], '500x1000': [104, 208], '1000x500': [208, 104] } },
  { key: 'P5.9', label: 'P5.9', pitchMm: 5.9524, resolution: { '500x500': [84, 84], '500x1000': [84, 168], '1000x500': [168, 84] } },
];

function findPanelSize(widthMm: number, heightMm: number): PanelSizePreset | undefined {
  return PANEL_SIZE_PRESETS.find((p) => p.widthMm === widthMm && p.heightMm === heightMm);
}

/** Panel resolution of a panel of the given size at the given pitch: the table for standard sizes, else rounded. */
export function getPitchResolution(preset: PitchPreset, widthMm: number, heightMm: number): { x: number; y: number } {
  const size = findPanelSize(widthMm, heightMm);
  if (size) {
    const [x, y] = preset.resolution[size.key];
    return { x, y };
  }
  return {
    x: Math.max(1, Math.round(widthMm / preset.pitchMm)),
    y: Math.max(1, Math.round(heightMm / preset.pitchMm)),
  };
}

// ---------- Derived selection (nothing is stored in the pattern) ----------

/** The panel size preset the pattern matches, or `custom`. */
export function matchPanelPreset(p: PresetFields): PanelSizeKey | Custom {
  return findPanelSize(p.physicalWidthMm, p.physicalHeightMm)?.key ?? CUSTOM_PRESET;
}

/** The pixel pitch preset that gives exactly the pattern's panel resolution at its panel size, or `custom`. */
export function matchPitchPreset(p: PresetFields): PitchKey | Custom {
  for (const preset of PITCH_PRESETS) {
    const res = getPitchResolution(preset, p.physicalWidthMm, p.physicalHeightMm);
    if (res.x === p.panelResX && res.y === p.panelResY) return preset.key;
  }
  return CUSTOM_PRESET;
}

// ---------- Applying presets ----------

/**
 * Patch for choosing a panel size. `custom` changes nothing (the current values stay and are edited by hand).
 * While a standard pixel pitch is active, the panel resolution follows the new size.
 */
export function applyPanelSizePreset(p: PresetFields, key: PanelSizeKey | Custom): PresetPatch {
  const size = PANEL_SIZE_PRESETS.find((s) => s.key === key);
  if (!size) return {};
  const patch: PresetPatch = { physicalWidthMm: size.widthMm, physicalHeightMm: size.heightMm };
  const pitchKey = matchPitchPreset(p);
  const pitch = PITCH_PRESETS.find((s) => s.key === pitchKey);
  if (pitch) {
    const res = getPitchResolution(pitch, size.widthMm, size.heightMm);
    patch.panelResX = res.x;
    patch.panelResY = res.y;
  }
  return patch;
}

/** Patch for choosing a pixel pitch. `custom` changes nothing. */
export function applyPitchPreset(p: PresetFields, key: PitchKey | Custom): PresetPatch {
  const pitch = PITCH_PRESETS.find((s) => s.key === key);
  if (!pitch) return {};
  const res = getPitchResolution(pitch, p.physicalWidthMm, p.physicalHeightMm);
  return { panelResX: res.x, panelResY: res.y };
}
