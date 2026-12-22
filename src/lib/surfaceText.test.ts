import { describe, expect, it } from 'vitest';
import { createDefaultSurface } from './defaults';
import { getSurfaceMetrics, getSurfaceNotices } from './projection';
import { describeStage, describeSurfaceNotice, formatMetersShort, getSurfaceStatus } from './surfaceText';

const cyclorama = createDefaultSurface({ name: 'CYC', widthM: 18, heightM: 4.5, mode: 'projectors', across: 3 });

describe('surface texts', () => {
  it('lists the facts of the status bar', () => {
    expect(getSurfaceStatus(getSurfaceMetrics(cyclorama))).toEqual(['4800 x 1200 px', '3.75 mm per px', '3 projectors']);
    const simple = createDefaultSurface();
    expect(getSurfaceStatus(getSurfaceMetrics(simple))).toEqual(['2700 x 1080 px', '3.7 mm per px']);
  });

  it('keeps a third decimal for lengths below 10 cm', () => {
    expect(formatMetersShort(1.23456)).toBe('1.23');
    expect(formatMetersShort(0.04567)).toBe('0.046');
  });

  it('gives every notice a chip and an explanation', () => {
    const odd = createDefaultSurface({ ...cyclorama, across: 2, blendRamps: false, cellM: 0.05, pxPerM: 20000 });
    const texts = getSurfaceNotices(odd).map(describeSurfaceNotice);
    expect(texts.map((t) => t.text)).toEqual([
      'Grid cell too small',
      'Auto overlap not possible',
      'Spill above and below',
      'Blend ramps off',
    ]);
    expect(texts[1]?.details).toBe(
      '2 x 1 projectors do not match the shape of this surface at any overlap from 5 to 50%, so 15% is used. ' +
        'Add a projector across, change the resolution, or accept the spill.',
    );
  });

  it('says which part of a too large surface can still be exported', () => {
    const huge = createDefaultSurface({ widthM: 500, pxPerM: 100 });
    const [notice] = getSurfaceNotices(huge).map(describeSurfaceNotice);
    expect(notice?.details).toContain('Use a lower resolution.');
  });

  it('names the stage picture', () => {
    expect(describeStage(cyclorama, getSurfaceMetrics(cyclorama))).toBe(
      'CYC with 3 projectors, whole image 4800 by 1200 pixels',
    );
  });
});
