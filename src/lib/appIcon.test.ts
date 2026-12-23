import { describe, expect, it } from 'vitest';
import { drawAppIcon } from './appIcon';
import { recordingContext } from './testCanvas';

function draw(side: number, shadowScale?: number) {
  const rec = recordingContext();
  drawAppIcon(rec.ctx, { x: 10, y: 20, w: side, h: side }, shadowScale);
  const gradients = rec.count('createLinearGradient') + rec.count('createRadialGradient');
  return { ...rec, gradients };
}

describe('drawAppIcon', () => {
  it('leaves out an icon under 10 px', () => {
    expect(draw(9.9).calls).toHaveLength(0);
    expect(draw(Number.NaN).calls).toHaveLength(0);
    expect(draw(10).count('fill')).toBeGreaterThan(0);
  });

  it('draws the full icon with each gradient created once, scaled from the 1024 grid', () => {
    const rec = draw(256);
    expect(rec.gradients).toBe(5);
    expect(rec.count('clip')).toBe(1);
    // Four slices of two arcs each
    expect(rec.count('arc')).toBe(8);
    expect(rec.calls).toContainEqual({ name: 'translate', args: [10, 20] });
    expect(rec.calls).toContainEqual({ name: 'scale', args: [0.25, 0.25] });
  });

  it('takes the simplified drawing below 32 px', () => {
    expect(draw(32).count('clip')).toBe(1);
    const rec = draw(24);
    expect(rec.gradients).toBe(2);
    expect(rec.count('clip')).toBe(0);
    expect(rec.count('arc')).toBe(8);
    expect(rec.calls).toContainEqual({ name: 'scale', args: [1.5, 1.5] });
  });

  it('casts the shadow with the plate alone', () => {
    for (const side of [24, 500]) {
      const rec = draw(side);
      expect(rec.values('shadowColor')).toEqual(['rgba(0, 0, 0, 0.45)', 'transparent']);
      expect(rec.values('shadowBlur')).toEqual([Math.max(2, side * 0.06)]);
    }
  });

  it('scales the shadow with a scaled drawing and has none at scale 0', () => {
    expect(draw(500, 0.5).values('shadowBlur')).toEqual([15]);
    expect(draw(500, 0).values('shadowBlur')).toEqual([]);
  });
});
