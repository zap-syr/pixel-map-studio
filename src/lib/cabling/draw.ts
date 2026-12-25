// Draws the cabling of one screen on a 2D context: panels, chains with arrows and labels, gaps, loose panels.
// The grid follows the zoom; lines and labels keep a readable size. Only what is visible is drawn.
import type { PanelKey } from '../../types/cabling';
import { clampScale, type ViewTransform } from '../viewZoom';
import { getChainColor, type CablingColors } from './colors';
import {
  findJumpers, getExtent, getGridKeys, getPresentMask, mirrorColumn, type PanelPitch, type ScreenGrid,
} from './grid';
import {
  getCellOrigin, getChainShape, type ChainAnchor, type ChainShape, type Point, type StageLayout,
} from './layout';
import { formatJumperLength } from './text';
import type { StageChain } from './view';

export interface StageScene {
  screen: ScreenGrid & PanelPitch;
  chains: readonly StageChain[];
  unconnected: readonly PanelKey[];
  /** The picked chain: its panels are tinted and the other chains fade. */
  picked: number | null;
  /** While a chain is drawn: the panels it took so far. */
  drawing: readonly PanelKey[] | null;
}

/** The area of a label of a chain, in pixels of the stage, for the pointer. */
export interface LabelBox {
  chain: number;
  end: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A panel narrower than this on screen has no label of its own. */
const LABEL_MIN_PX = 40;
const ARROW_MIN_PX = 16;
/** The font of a label of a chain at full size, and the smallest it shrinks to. */
const LABEL_FONT_PX = 12;
const LABEL_MIN_FONT_PX = 9;
const FONT = '"Inter Variable", "Segoe UI", system-ui, sans-serif';

export function drawStage(
  ctx: CanvasRenderingContext2D,
  scene: StageScene,
  layout: StageLayout,
  view: ViewTransform,
  size: { width: number; height: number },
  colors: CablingColors,
): LabelBox[] {
  const { scale } = view;
  const cellW = layout.cellWidth * scale;
  const cellH = layout.cellHeight * scale;
  const toScreen = ({ x, y }: Point): Point => ({ x: view.x + x * scale, y: view.y + y * scale });
  ctx.clearRect(0, 0, size.width, size.height);
  if (!(scale > 0)) return [];

  const panelRect = (key: PanelKey) => {
    const origin = toScreen(getCellOrigin(layout, key));
    return { x: origin.x, y: origin.y, w: cellW, h: cellH };
  };
  const isVisible = (x: number, y: number, margin: number) =>
    x >= -margin && y >= -margin && x <= size.width + margin && y <= size.height + margin;

  // ---------- Panels ----------
  const mask = getPresentMask(scene.screen);
  const keys = getGridKeys(layout.cols, layout.rows);
  const fromColumn = Math.max(0, Math.floor(-view.x / cellW));
  const toColumn = Math.min(layout.cols, Math.ceil((size.width - view.x) / cellW));
  const fromRow = Math.max(0, Math.floor(-view.y / cellH));
  const toRow = Math.min(layout.rows, Math.ceil((size.height - view.y) / cellH));
  const labelled = cellW >= LABEL_MIN_PX && cellH >= 16;
  const labelSize = 11 * clampScale(scale, 0.9, 1.4);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.font = `400 ${labelSize}px ${FONT}`;

  for (let row = fromRow; row < toRow; row++) {
    for (let column = fromColumn; column < toColumn; column++) {
      const col = layout.rear ? mirrorColumn(column + 1, layout.cols) : column + 1;
      const index = row * layout.cols + col - 1;
      const x = view.x + column * cellW;
      const y = view.y + row * cellH;
      const present = mask[index] === 1;
      ctx.fillStyle = present ? colors.panel : colors.hole;
      ctx.fillRect(x, y, cellW, cellH);
      if (!present) hatch(ctx, x, y, cellW, cellH, colors.holeStripe);
      ctx.strokeStyle = colors.panelLine;
      ctx.lineWidth = 1;
      if (cellW >= 4) ctx.strokeRect(x, y, cellW, cellH);
      if (present && labelled) {
        ctx.fillStyle = colors.label;
        ctx.fillText(keys[index]!, x + 5, y + labelSize + 3);
      }
    }
  }
  ctx.strokeStyle = colors.screenLine;
  ctx.lineWidth = 1;
  ctx.strokeRect(view.x, view.y, layout.cols * cellW, layout.rows * cellH);

  // ---------- Tinted panels ----------
  const tint = (panels: readonly PanelKey[], color: string, alpha: number, outline: 'solid' | 'dashed' | null) => {
    for (const key of panels) {
      const { x, y, w, h } = panelRect(key);
      if (!isVisible(x, y, Math.max(w, h))) continue;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      if (!outline) continue;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash(outline === 'dashed' ? [4, 3] : []);
      ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
      ctx.setLineDash([]);
    }
  };
  tint(scene.unconnected, colors.warning, 0.14, 'dashed');

  scene.chains.forEach((chain, i) => {
    if (chain.level !== 'over' || chain.panels.length === 0) return;
    tint(chain.panels, colors.danger, 0.14, null);
    const { minRow, maxRow, minCol, maxCol } = getExtent(chain.panels);
    const left = layout.rear ? mirrorColumn(maxCol, layout.cols) : minCol;
    ctx.strokeStyle = colors.danger;
    ctx.lineWidth = scene.picked === i ? 2.5 : 1.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(
      view.x + (left - 1) * cellW + 3,
      view.y + (minRow - 1) * cellH + 3,
      (maxCol - minCol + 1) * cellW - 6,
      (maxRow - minRow + 1) * cellH - 6,
    );
    ctx.setLineDash([]);
  });

  const colorOf = (i: number) => getChainColor(scene.chains[i]!.color);
  const picked = scene.picked === null ? undefined : scene.chains[scene.picked];
  if (picked) tint(picked.panels, colorOf(scene.picked!), 0.14, 'solid');
  if (picked && scene.drawing) tint(scene.drawing, colorOf(scene.picked!), 0.3, 'dashed');

  // ---------- Chains ----------
  const lineWidth = 4 * clampScale(scale, 0.5, 1.25);
  const arrowSize = clampScale(scale, 0.6, 1.25);
  const shapes = scene.chains.map((chain) => getChainShape(layout, chain.panels, chain.endLabel !== null));
  // The picked chain goes last, on top
  const order = shapes.map((_, i) => i).sort((a, b) => Number(a === scene.picked) - Number(b === scene.picked));
  const boxes: LabelBox[] = [];
  const fade = (i: number) => (picked && i !== scene.picked ? 0.35 : 1);
  /*
   * A label too wide for its panel makes all of them smaller, so that a row of labels reads the same way. Only
   * when that would take a font too small to read do they stand upright.
   */
  const fullSize = clampScale(scale, 0.8, 1.25);
  const widest = scene.chains
    .flatMap((chain) => [chain.label, chain.endLabel])
    .reduce((max, text) => (text === null ? max : Math.max(max, chainLabelSize(text, fullSize).width)), 0);
  const shrink = widest > cellW + 2 ? (cellW + 2) / widest : 1;
  const upright = LABEL_FONT_PX * fullSize * shrink < LABEL_MIN_FONT_PX;
  const labelScale = upright ? fullSize : fullSize * shrink;
  if (!labelled) {
    // The edge numbers stand beyond the labels that are outside the grid on their side
    let above = 0;
    let before = 0;
    shapes.forEach((shape, i) => {
      const chain = scene.chains[i]!;
      for (const [anchor, text] of [[shape?.start, chain.label], [shape?.end, chain.endLabel]] as const) {
        if (!anchor || text === null) continue;
        if (anchor.side === 'top') above = Math.max(above, labelMetrics(text).halfHeight * 2 + 4);
        if (anchor.side === 'left') before = Math.max(before, labelMetrics(text).halfWidth * 2 + 4);
      }
    });
    drawEdgeNumbers(above, before);
  }

  for (const i of order) {
    const shape = shapes[i];
    if (!shape) continue;
    const color = colorOf(i);
    ctx.globalAlpha = fade(i);
    const lengths = drawLine(shape, i, color);
    if (cellW >= ARROW_MIN_PX) {
      ctx.fillStyle = color;
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 1;
      const dashed = new Set(lengths.map((length) => length.step));
      shape.arrows.forEach((arrow, step) => {
        const { x, y } = toScreen(arrow);
        if (!dashed.has(step) && isVisible(x, y, 20)) drawArrow(ctx, x, y, arrow.angle, arrowSize);
      });
      lengths.forEach(drawLength);
    }
    if (scene.chains[i]!.endMark) {
      const { x, y } = toScreen(shape.panels[shape.panels.length - 1]!);
      const side = 14 * arrowSize;
      ctx.fillStyle = color;
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 1;
      roundRect(ctx, x - side / 2, y - side / 2, side, side, 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // Labels above all lines
  for (const i of order) {
    const shape = shapes[i];
    const chain = scene.chains[i]!;
    if (!shape) continue;
    ctx.globalAlpha = fade(i);
    drawLabel(i, chain.label, shape.start, false);
    if (chain.endLabel !== null && shape.end) drawLabel(i, chain.endLabel, shape.end, true);
  }
  ctx.globalAlpha = 1;

  // The handle at the end of the picked chain, to drag it on
  const handle = picked ? shapes[scene.picked!] : null;
  if (handle) {
    const { x, y } = toScreen(handle.panels[handle.panels.length - 1]!);
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fillStyle = colors.text;
    ctx.fill();
    ctx.strokeStyle = colorOf(scene.picked!);
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  return boxes;

  function chainLabelSize(text: string, k: number) {
    ctx.font = `600 ${LABEL_FONT_PX * k}px ${FONT}`;
    return { k, width: Math.max(36 * k, ctx.measureText(text).width + 14 * k), height: 20 * k };
  }

  function labelMetrics(text: string) {
    const { k, width, height } = chainLabelSize(text, labelScale);
    const halfWidth = (upright ? height : width) / 2;
    const halfHeight = (upright ? width : height) / 2;
    return { k, width, height, halfWidth, halfHeight };
  }

  /** Where a label stands on screen: one outside the grid keeps clear of it at any zoom. */
  function placeLabel(anchor: ChainAnchor, text: string): Point {
    const { halfWidth, halfHeight } = labelMetrics(text);
    const point = toScreen(anchor);
    switch (anchor.side) {
      case 'top':
        return { x: point.x, y: Math.min(point.y, view.y - halfHeight - 4) };
      case 'bottom':
        return { x: point.x, y: Math.max(point.y, view.y + layout.height * scale + halfHeight + 4) };
      case 'left':
        return { x: Math.min(point.x, view.x - halfWidth - 4), y: point.y };
      case 'right':
        return { x: Math.max(point.x, view.x + layout.width * scale + halfWidth + 4), y: point.y };
      default:
        return point;
    }
  }

  function drawLabel(i: number, text: string, anchor: ChainAnchor, end: boolean) {
    const { x, y } = placeLabel(anchor, text);
    const { k, width, height, halfWidth, halfHeight } = labelMetrics(text);
    boxes.push({ chain: i, end, x: x - halfWidth, y: y - halfHeight, width: halfWidth * 2, height: halfHeight * 2 });
    if (!isVisible(x, y, Math.max(width, height))) return;
    const color = colorOf(i);
    const over = scene.chains[i]!.level === 'over';
    ctx.save();
    ctx.translate(x, y);
    if (upright) ctx.rotate(-Math.PI / 2);
    roundRect(ctx, -width / 2, -height / 2, width, height, (end ? 3 : 10) * k);
    ctx.fillStyle = end ? colors.box : color;
    ctx.fill();
    const stroke = over ? colors.danger : scene.picked === i ? colors.accent : end ? color : null;
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = end ? colors.text : colors.darkText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  /** The line of a chain. Returns its steps over removed panels: they are dashed, named and without an arrow. */
  function drawLine(shape: ChainShape, i: number, color: string) {
    const chain = scene.chains[i]!;
    const gaps =
      scene.screen.removedPanels.length > 0
        ? findJumpers(chain.panels, scene.screen, mask).filter((jumper) => jumper.crossesGap)
        : [];
    const crossed = new Set(gaps.map((jumper) => jumper.to));
    const points = shape.panels.map(toScreen);
    const named: { text: string; x: number; y: number; step: number }[] = [];
    // From the label at the start to the one at the end
    const from = shape.start.side === 'inside' ? null : placeLabel(shape.start, chain.label);
    const to =
      shape.end && shape.end.side !== 'inside' && chain.endLabel !== null ? placeLabel(shape.end, chain.endLabel) : null;
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (from) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(points[0]!.x, points[0]!.y);
    } else ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let p = 1; p < points.length; p++) {
      if (crossed.has(chain.panels[p]!)) ctx.moveTo(points[p]!.x, points[p]!.y);
      else ctx.lineTo(points[p]!.x, points[p]!.y);
    }
    if (to) ctx.lineTo(to.x, to.y);
    ctx.stroke();

    for (const jumper of gaps) {
      const at = chain.panels.indexOf(jumper.to);
      const a = points[at - 1]!;
      const b = points[at]!;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
      named.push({ text: formatJumperLength(jumper.lengthMm), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, step: at - 1 });
    }
    return named;
  }

  function drawLength({ text, x, y }: { text: string; x: number; y: number }) {
    ctx.font = `600 11px ${FONT}`;
    const width = ctx.measureText(text).width + 8;
    ctx.fillStyle = colors.background;
    roundRect(ctx, x - width / 2, y - 8, width, 16, 3);
    ctx.fill();
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 1);
  }

  /** Column numbers above the screen and row numbers left of it, when the panels are too small for labels. */
  function drawEdgeNumbers(above: number, before: number) {
    ctx.font = `400 11px ${FONT}`;
    ctx.fillStyle = colors.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const everyColumn = Math.max(1, Math.ceil(22 / cellW));
    for (let column = fromColumn; column < toColumn; column++) {
      const col = layout.rear ? mirrorColumn(column + 1, layout.cols) : column + 1;
      if ((col - 1) % everyColumn === 0) ctx.fillText(String(col), view.x + (column + 0.5) * cellW, view.y - above - 6);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const everyRow = Math.max(1, Math.ceil(14 / cellH));
    for (let row = fromRow; row < toRow; row++) {
      if (row % everyRow === 0) ctx.fillText(String(row + 1), view.x - before - 6, view.y + (row + 0.5) * cellH);
    }
  }
}

/** The stripes of a removed panel. */
function hatch(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  if (w < 6) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const step = Math.max(6, w / 7);
  for (let at = -h; at < w; at += step) {
    ctx.moveTo(x + at, y + h);
    ctx.lineTo(x + at + h, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, k: number) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const at = (along: number, across: number): [number, number] => [
    x + (along * cos - across * sin) * k,
    y + (along * sin + across * cos) * k,
  ];
  ctx.beginPath();
  ctx.moveTo(...at(6, 0));
  ctx.lineTo(...at(-6, 7));
  ctx.lineTo(...at(-6, -7));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
