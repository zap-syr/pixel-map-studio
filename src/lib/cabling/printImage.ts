/** A drawing of the cabling on a canvas of its own, for a page or a PNG: the stage in light colors. */
import { getCanvasLimitError } from '../calc';
import { releaseCanvas } from '../drawProjection';
import { createDrawingCanvas } from '../exportPng';
import { drawStage, type Drawn, type StageScene } from './draw';
import { CELL_WIDTH, getFullWindow, type StageLayout } from './layout';
import { PRINT_COLORS } from './print';

/** Room around the grid while drawing; what stays empty is cut off again. */
const MARGIN = { left: 150, right: 150, top: 160, bottom: 140 };
const EDGE = 4;
/** Sharpest drawing: pixels of the image for each pixel of the stage. */
const MAX_DENSITY = 4;

export interface CablingDrawing {
  canvas: HTMLCanvasElement;
  /** In pixels of the stage: the size the drawing has on paper follows from them. */
  width: number;
  height: number;
  drawn: Drawn;
}

/** Where the grid, or the part of it, lies while it is drawn: pure. */
export function getDrawingFrame(scene: StageScene, layout: StageLayout, scale: number) {
  const window = scene.window ?? getFullWindow(layout);
  const cellW = CELL_WIDTH * scale;
  const cellH = layout.cellHeight * scale;
  const grid = { width: (window.toCol - window.fromCol + 1) * cellW, height: (window.toRow - window.fromRow + 1) * cellH };
  const size = {
    width: MARGIN.left + grid.width + MARGIN.right,
    height: MARGIN.top + grid.height + MARGIN.bottom,
  };
  const view = {
    scale,
    x: MARGIN.left - (window.fromCol - 1) * cellW,
    y: MARGIN.top - (window.fromRow - 1) * cellH,
  };
  return { grid, size, view };
}

/** `scale` is the zoom of the stage, `maxSide` the longest side the image may have. */
export function drawCablingDrawing(
  scene: StageScene,
  layout: StageLayout,
  scale: number,
  maxSide: number,
): CablingDrawing {
  const { grid, size, view } = getDrawingFrame(scene, layout, scale);
  let density = Math.min(MAX_DENSITY, maxSide / Math.max(size.width, size.height));
  // A huge screen still has to fit what a canvas can hold
  while (getCanvasLimitError(Math.ceil(size.width * density), Math.ceil(size.height * density))) density *= 0.8;

  const { canvas, ctx } = createDrawingCanvas(Math.ceil(size.width * density), Math.ceil(size.height * density));
  ctx.scale(density, density);
  const drawn = drawStage(ctx, scene, layout, view, size, PRINT_COLORS);

  const { beyond } = drawn;
  const left = Math.max(0, MARGIN.left - beyond.left - EDGE);
  const top = Math.max(0, MARGIN.top - beyond.top - EDGE);
  const width = Math.min(size.width, MARGIN.left + grid.width + beyond.right + EDGE) - left;
  const height = Math.min(size.height, MARGIN.top + grid.height + beyond.bottom + EDGE) - top;
  const cut = createDrawingCanvas(Math.round(width * density), Math.round(height * density));
  cut.ctx.drawImage(
    canvas,
    left * density,
    top * density,
    width * density,
    height * density,
    0,
    0,
    cut.canvas.width,
    cut.canvas.height,
  );
  releaseCanvas(canvas);
  return { canvas: cut.canvas, width, height, drawn };
}

/** What the drawing depends on, for the cache of the images. */
export function cablingDrawingKey(scene: StageScene, layout: StageLayout, scale: number, maxSide: number): string {
  const { cols, rows, physicalWidthMm, physicalHeightMm, removedPanels } = scene.screen;
  return JSON.stringify([
    'cabling',
    maxSide,
    scale,
    layout.rear,
    [cols, rows, physicalWidthMm, physicalHeightMm, removedPanels],
    scene.window ?? null,
    scene.paper,
    scene.chains,
    scene.unconnected,
    scene.elsewhere,
  ]);
}
