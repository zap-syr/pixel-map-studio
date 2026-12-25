import type { CanvasColors } from '../../lib/canvasColors';

/** Diagonal stripes over what is outside an output, as one tile. */
export function createHatch(colors: CanvasColors): HTMLImageElement {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 8;
  const ctx = tile.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colors.hatchBackground;
    ctx.fillRect(0, 0, 8, 8);
    ctx.strokeStyle = colors.hatch;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (const shift of [-8, 0, 8]) {
      ctx.moveTo(shift - 1, 9);
      ctx.lineTo(shift + 9, -1);
    }
    ctx.stroke();
  }
  // Konva draws a canvas as a pattern; its types only name an image
  return tile as unknown as HTMLImageElement;
}
