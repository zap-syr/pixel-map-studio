import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from './defaults';
import {
  PANEL_SIZE_PRESETS,
  PITCH_PRESETS,
  applyPanelSizePreset,
  applyPitchPreset,
  getPitchResolution,
  matchPanelPreset,
  matchPitchPreset,
} from './presets';

describe('preset table', () => {
  it('has the documented presets', () => {
    expect(PANEL_SIZE_PRESETS.map((p) => p.key)).toEqual(['500x500', '500x1000', '1000x500']);
    expect(PITCH_PRESETS.map((p) => p.key)).toEqual([
      'P0.93', 'P1.25', 'P1.56', 'P1.95', 'P2.5', 'P2.6', 'P2.84', 'P2.97', 'P3.91', 'P4.81', 'P5.9',
    ]);
  });

  it('agrees with panel size / pitch rounded to whole pixels', () => {
    for (const pitch of PITCH_PRESETS) {
      for (const size of PANEL_SIZE_PRESETS) {
        const [x, y] = pitch.resolution[size.key];
        expect(x).toBe(Math.round(size.widthMm / pitch.pitchMm));
        expect(y).toBe(Math.round(size.heightMm / pitch.pitchMm));
      }
    }
  });
});

describe('matchPanelPreset', () => {
  it('derives the preset from the physical size', () => {
    expect(matchPanelPreset({ physicalWidthMm: 500, physicalHeightMm: 500, panelResX: 1, panelResY: 1 })).toBe('500x500');
    expect(matchPanelPreset({ physicalWidthMm: 500, physicalHeightMm: 1000, panelResX: 1, panelResY: 1 })).toBe('500x1000');
    expect(matchPanelPreset({ physicalWidthMm: 1000, physicalHeightMm: 500, panelResX: 1, panelResY: 1 })).toBe('1000x500');
  });

  it('reports custom for any other size', () => {
    expect(matchPanelPreset({ physicalWidthMm: 600, physicalHeightMm: 337.5, panelResX: 1, panelResY: 1 })).toBe('custom');
  });
});

describe('matchPitchPreset', () => {
  it('matches the default pattern to P2.6', () => {
    expect(matchPitchPreset(createDefaultPattern())).toBe('P2.6');
  });

  it('matches standard sizes through the lookup table', () => {
    const p = createDefaultPattern({ physicalWidthMm: 500, physicalHeightMm: 1000, panelResX: 168, panelResY: 336 });
    expect(matchPitchPreset(p)).toBe('P2.97');
  });

  it('matches custom sizes through rounding', () => {
    const p = createDefaultPattern({ physicalWidthMm: 600, physicalHeightMm: 337.5, panelResX: 240, panelResY: 135 });
    expect(matchPitchPreset(p)).toBe('P2.5');
  });

  it('reports custom for a manual resolution', () => {
    expect(matchPitchPreset(createDefaultPattern({ panelResX: 190 }))).toBe('custom');
    expect(matchPitchPreset(createDefaultPattern({ panelResX: 192, panelResY: 200 }))).toBe('custom');
  });
});

describe('applyPitchPreset', () => {
  it('sets the panel resolution for the current panel size', () => {
    expect(applyPitchPreset(createDefaultPattern(), 'P3.91')).toEqual({ panelResX: 128, panelResY: 128 });
    const tall = createDefaultPattern({ physicalHeightMm: 1000 });
    expect(applyPitchPreset(tall, 'P3.91')).toEqual({ panelResX: 128, panelResY: 256 });
  });

  it('computes the resolution of a custom panel size', () => {
    const p = createDefaultPattern({ physicalWidthMm: 600, physicalHeightMm: 337.5 });
    expect(applyPitchPreset(p, 'P1.25')).toEqual({ panelResX: 480, panelResY: 270 });
  });

  it('leaves the pattern alone for custom', () => {
    expect(applyPitchPreset(createDefaultPattern(), 'custom')).toEqual({});
  });
});

describe('applyPanelSizePreset', () => {
  it('sets the size and recalculates the resolution while a standard pitch is active', () => {
    const p = createDefaultPattern(); // 500 x 500 mm, P2.6
    expect(applyPanelSizePreset(p, '500x1000')).toEqual({
      physicalWidthMm: 500,
      physicalHeightMm: 1000,
      panelResX: 192,
      panelResY: 384,
    });
  });

  it('keeps a manual resolution when no standard pitch matches', () => {
    const p = createDefaultPattern({ panelResX: 190 });
    expect(applyPanelSizePreset(p, '1000x500')).toEqual({ physicalWidthMm: 1000, physicalHeightMm: 500 });
  });

  it('leaves everything alone for custom', () => {
    expect(applyPanelSizePreset(createDefaultPattern(), 'custom')).toEqual({});
  });

  it('round trips: the patched pattern matches the chosen presets', () => {
    const p = createDefaultPattern();
    const resized = { ...p, ...applyPanelSizePreset(p, '1000x500') };
    const next = { ...resized, ...applyPitchPreset(resized, 'P1.95') };
    expect(matchPanelPreset(next)).toBe('1000x500');
    expect(matchPitchPreset(next)).toBe('P1.95');
    expect([next.panelResX, next.panelResY]).toEqual([512, 256]);
    const p195 = PITCH_PRESETS.find((s) => s.key === 'P1.95');
    expect(p195 && getPitchResolution(p195, 1000, 500)).toEqual({ x: 512, y: 256 });
  });
});
