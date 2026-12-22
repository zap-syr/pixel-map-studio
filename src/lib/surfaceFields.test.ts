import { describe, expect, it } from 'vitest';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';
import { colorPatch, getColorChoice, getOverlapBase, getResolutionChoice, manualOverlapPatch } from './surfaceFields';

const simple = createDefaultSurface();
const split = createDefaultSurface({ mode: 'projectors' });

describe('surface form fields', () => {
  it('shows the mode, or the fit of the simple resolution', () => {
    expect(getResolutionChoice(simple)).toBe('height');
    expect(getResolutionChoice(split)).toBe('projectors');
  });

  it('counts overlap pixels along the seams', () => {
    expect(getOverlapBase(getSurfaceMetrics(split))).toBe(1920);
    expect(getOverlapBase(getSurfaceMetrics({ ...split, across: 1, down: 2 }))).toBe(1200);
    expect(getOverlapBase(getSurfaceMetrics({ ...split, across: 1, down: 1 }))).toBe(1920);
  });

  it('limits a typed overlap and makes it manual', () => {
    expect(manualOverlapPatch(0.2)).toEqual({ overlap: 0.2, autoOverlap: false });
    expect(manualOverlapPatch(9)).toEqual({ overlap: 0.5, autoOverlap: false });
    expect(manualOverlapPatch(-1)).toEqual({ overlap: 0, autoOverlap: false });
  });

  it('offers own projector colors only with projectors', () => {
    expect(getColorChoice(split)).toBe('projector');
    expect(getColorChoice(simple)).toBe('blue');
    expect(colorPatch(simple, 'red')).toEqual({ colorTheme: 'red' });
    expect(colorPatch(split, 'red')).toEqual({ colorTheme: 'red', projectorColors: false });
    expect(colorPatch(split, 'projector')).toEqual({ projectorColors: true });
  });
});
