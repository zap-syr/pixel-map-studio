import { describe, expect, it } from 'vitest';
import type { SurfaceConfig } from '../types/surface';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics } from './projection';
import { describeImageSize, describeOutputs, describeSeam, ellipsize, getProjectorStatus, shortName } from './projectorText';

const metrics = (extra: Partial<SurfaceConfig> = {}) =>
  getSurfaceMetrics(
    createDefaultSurface({ mode: 'projectors', gridChosen: true, across: 3, down: 1, widthM: 18, heightM: 4.5, ...extra }),
  );

describe('texts of the Projectors view', () => {
  it('states what one projector gets', () => {
    expect(getProjectorStatus(metrics())).toEqual(['1920 x 1200 px per projector', '3.75 mm per px']);
    expect(getProjectorStatus(metrics({ mode: 'simple' }))).toEqual(['No outputs']);
    expect(describeImageSize(metrics(), 'metric')).toBe('7.2 x 4.5 m');
    expect(describeImageSize(metrics(), 'imperial')).toBe('23\' 7" x 14\' 9"');
    expect(describeImageSize(metrics({ mode: 'simple' }), 'metric')).toBe('-');
  });

  it('names the blended edges of an output', () => {
    const m = metrics();
    expect(describeSeam(m, m.crops[0]!, true)).toBe('Blend 480 px right');
    expect(describeSeam(m, m.crops[1]!, true, true)).toBe('Blend 480 px');
    expect(describeSeam(m, m.crops[1]!, false)).toBe('Overlap 480 px left and right');
    const grid = metrics({ across: 2, down: 2, widthM: 12, heightM: 7.5 });
    expect(describeSeam(grid, grid.crops[3]!, true)).toBe(`Blend ${grid.overlapX} px left, ${grid.overlapY} px top`);
    const one = metrics({ across: 1 });
    expect(describeSeam(one, one.crops[0]!, true)).toBe('No blend');
  });

  it('cuts a text that does not fit between letters, with three points', () => {
    const measure = (text: string) => text.length * 10;
    expect(ellipsize('Left tower', 100, measure)).toBe('Left tower');
    expect(ellipsize('Left tower', 90, measure)).toBe('Left t...');
    expect(ellipsize('Left tower', 80, measure)).toBe('Left...');
    expect(ellipsize('Left tower', 20, measure)).toBe('');
  });

  it('counts the projectors and shortens long names', () => {
    expect(describeOutputs('CYC', metrics())).toBe('Outputs of the 3 projectors of CYC');
    expect(describeOutputs('CYC', metrics({ across: 1 }))).toBe('Outputs of the 1 projector of CYC');
    expect(shortName('PJ 1')).toBe('PJ 1');
    expect(shortName('Left tower')).toBe('Left tow..');
  });
});
