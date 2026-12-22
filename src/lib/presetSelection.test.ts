import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import {
  formatPitchResolution,
  getPanelSizePatch,
  getPanelSizeValue,
  getPitchValue,
  getResolutionHint,
} from './presetSelection';
import { PITCH_PRESETS, applyPanelSizePreset, applyPitchPreset } from './presets';

describe('select values', () => {
  it('derive from the numbers', () => {
    const p = createDefaultPattern();
    expect(getPanelSizeValue(p, false)).toBe('500x500');
    expect(getPitchValue(p, false)).toBe('P2.6');
  });

  it('show Custom when the user picked it, even if the numbers match a preset', () => {
    const p = createDefaultPattern();
    expect(getPanelSizeValue(p, true)).toBe('custom');
    expect(getPitchValue(p, true)).toBe('custom');
  });

  it('show Custom for numbers that match nothing', () => {
    const p = createDefaultPattern({ physicalWidthMm: 600, panelResX: 123 });
    expect(getPanelSizeValue(p, false)).toBe('custom');
    expect(getPitchValue(p, false)).toBe('custom');
  });

  it('follow a preset that was applied through a patch', () => {
    const p = createDefaultPattern();
    const resized = { ...p, ...applyPanelSizePreset(p, '500x1000') };
    expect(getPanelSizeValue(resized, false)).toBe('500x1000');
    // The pixel pitch stays selected while the panel size changes, with the matching resolution
    expect(getPitchValue(resized, false)).toBe('P2.6');
    const finer = { ...resized, ...applyPitchPreset(resized, 'P1.56') };
    expect(getPitchValue(finer, false)).toBe('P1.56');
    expect([finer.panelResX, finer.panelResY]).toEqual([320, 640]);
  });
});

describe('option and chip text', () => {
  it('shows the resolution a pitch gives at the current panel size', () => {
    const p = createDefaultPattern({ physicalHeightMm: 1000 });
    const p26 = PITCH_PRESETS.find((x) => x.key === 'P2.6');
    expect(p26 && formatPitchResolution(p26, p)).toBe('192 x 384 px');
  });

  it('labels the resolution as automatic or custom', () => {
    expect(getResolutionHint('P2.6')).toBe('Auto - from P2.6');
    expect(getResolutionHint('custom', true)).toBe('Custom');
  });

  it('explains a Custom pitch that the user did not pick', () => {
    expect(getResolutionHint('custom')).toBe('Pitch from resolution');
  });
});

describe('getPanelSizePatch', () => {
  it('lets the resolution follow the size while a standard pitch is active', () => {
    const p = createDefaultPattern();
    const patch = getPanelSizePatch(p, '500x1000', false);
    expect(patch.panelResY).toBe(384);
  });

  it('keeps the typed resolution when Custom pitch was chosen explicitly', () => {
    const p = createDefaultPattern();
    expect(getPanelSizePatch(p, '500x1000', true)).toEqual({ physicalWidthMm: 500, physicalHeightMm: 1000 });
  });

  it('changes nothing for a custom size', () => {
    expect(getPanelSizePatch(createDefaultPattern(), 'custom', true)).toEqual({});
  });
});
