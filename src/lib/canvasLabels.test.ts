import { describe, expect, it } from 'vitest';
import { placeCanvasLabels } from './canvasLabels';

const widthPerPx = (text: string) => text.length * 0.6;
const rect = (x: number, width: number, y = 0) => ({ x, y, width, height: 1000 });

describe('placeCanvasLabels', () => {
  it('keeps the size and the top left corner when the screen is wide enough', () => {
    const [label] = placeCanvasLabels([rect(500, 2000)], ['TL:500,0'], 100, widthPerPx);
    expect(label).toMatchObject({ fontSize: 100, box: { x: 500, y: 0, height: 140 } });
  });

  it('goes left of a narrow screen when that space is empty', () => {
    const [label] = placeCanvasLabels([rect(2000, 300)], ['TL:2000,0'], 100, widthPerPx);
    expect(label!.box.x + label!.box.width).toBeCloseTo(2000);
    expect(label!.fontSize).toBe(100);
  });

  it('shrinks inside a narrow screen that has a neighbor or the edge on its left', () => {
    const labels = placeCanvasLabels([rect(0, 350), rect(350, 350)], ['TL:0,0', 'TL:350,0'], 100, widthPerPx);
    for (const [i, label] of labels.entries()) {
      expect(label.box.x).toBe(i * 350);
      expect(label.fontSize).toBeLessThan(100);
      expect(label.fontSize).toBeGreaterThanOrEqual(60);
    }
  });
});
