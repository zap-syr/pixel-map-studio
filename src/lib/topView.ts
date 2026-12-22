/**
 * Top view of the wall and the projectors of one row with their beams, to scale. Coordinates are those of its
 * SVG view box.
 */
import { getThrowDistance, type SurfaceMetrics } from './projection';
import type { SurfaceConfig } from '../types/surface';

export const TOP_VIEW = { width: 300, height: 158, wallY: 22 };
/** Room for the beams; the distance bracket is drawn left of it. */
const MAX_WIDTH = 252;
const MAX_DEPTH = 108;

export interface Beam {
  /** Projector index. */
  index: number;
  /** Ends of its image on the wall, and the lens below it. */
  x1: number;
  x2: number;
  cx: number;
  /** Half the width of the projector body. */
  half: number;
  selected: boolean;
}

export interface TopView {
  lensY: number;
  /** The whole image on the wall, and the surface within it. */
  image: { x1: number; x2: number };
  wall: { x1: number; x2: number };
  beams: Beam[];
  /** Horizontal position of the distance bracket. */
  distanceX: number;
}

export function getTopView(s: SurfaceConfig, metrics: SurfaceMetrics, selected: number): TopView {
  const distance = getThrowDistance(s, metrics);
  const total = metrics.width * metrics.mPerPx;
  const scale = Math.min(MAX_WIDTH / total, MAX_DEPTH / distance);
  const x0 = TOP_VIEW.width / 2 - (total * scale) / 2;
  const imageWidth = metrics.outputWidthM * scale;
  const row = metrics.crops[selected]?.row ?? 0;
  const beams = metrics.crops
    .filter((crop) => crop.row === row)
    .map((crop): Beam => {
      const x1 = x0 + crop.x * metrics.mPerPx * scale;
      return {
        index: crop.index,
        x1,
        x2: x1 + imageWidth,
        cx: x1 + imageWidth / 2,
        half: Math.min(9, Math.max(3, imageWidth * 0.3)),
        selected: crop.index === selected,
      };
    });
  const wallStart = x0 + metrics.spillXM * scale;
  return {
    lensY: TOP_VIEW.wallY + distance * scale,
    image: { x1: x0, x2: x0 + total * scale },
    wall: { x1: wallStart, x2: wallStart + s.widthM * scale },
    beams,
    distanceX: x0 - 12,
  };
}
