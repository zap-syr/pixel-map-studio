// Draws the cabling of one screen on a 2D context: panels, chains with arrows and labels, gaps, loose panels,
// the parts of the units. The grid follows the zoom; lines and labels keep a readable size. Only what is visible
// is drawn.
import type { PanelKey } from '../../types/cabling';
import { clampScale, type ViewTransform } from '../viewZoom';
import { getChainColor, type CablingColors } from './colors';
import {
  findJumpers, getExtent, getGridKeys, getPresentMask, mirrorColumn, type PanelPitch, type ScreenGrid,
} from './grid';
import { LABEL_HEIGHT, placeLabels, sizeLabels, type LabelRequest, type Obstacle, type Rect } from './labels';
import {
  getCellOrigin, getChainPoint, getChainShape, getUnitGroups, type ChainAnchor, type ChainShape, type Point,
  type Side, type StageLayout, type UnitGroups,
} from './layout';
import { formatJumperLength, getUnitLetter } from './text';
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
export interface LabelBox extends Rect {
  chain: number;
  end: boolean;
}

export interface Drawn {
  boxes: LabelBox[];
  /** Some label of a chain, or length of a jumper, has no place at this zoom. */
  hiddenLabels: boolean;
  hiddenLengths: boolean;
}

/** A panel smaller than this on screen has no label of its own: its column and row are numbered at the edges. */
export const hasPanelLabels = (layout: StageLayout, scale: number) =>
  layout.cellWidth * scale >= 40 && layout.cellHeight * scale >= 16;

const ARROW_MIN_PX = 16;
/** The font of a label of a chain at full size. */
const LABEL_FONT_PX = 12;
const FONT = '"Inter Variable", "Segoe UI", system-ui, sans-serif';
/** A label outside the grid may move this many places further out to get out of the way of another. */
const LEVELS = [0, 1, 2];

/** On the stage a chain without a port says so; "#2" is only its name in lists. */
const NO_PORT = 'no port';

/** The text of a label without what follows its first space: "C4 L1" without the phase. */
const shortText = (text: string) => (text === NO_PORT ? text : text.split(' ')[0]!);

interface Label {
  chain: number;
  end: boolean;
  side: ChainAnchor['side'];
  text: string;
  scale: number;
  upright: boolean;
}

interface Gap {
  chain: number;
  /** The step of the chain that crosses removed panels. */
  step: number;
  text: string;
}

export function drawStage(
  ctx: CanvasRenderingContext2D,
  scene: StageScene,
  layout: StageLayout,
  view: ViewTransform,
  size: { width: number; height: number },
  colors: CablingColors,
): Drawn {
  const { scale } = view;
  const cellW = layout.cellWidth * scale;
  const cellH = layout.cellHeight * scale;
  const toScreen = ({ x, y }: Point): Point => ({ x: view.x + x * scale, y: view.y + y * scale });
  ctx.clearRect(0, 0, size.width, size.height);
  if (!(scale > 0)) return { boxes: [], hiddenLabels: false, hiddenLengths: false };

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
  const labelled = hasPanelLabels(layout, scale);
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

  const colorOf = (i: number) => (scene.chains[i]!.loose ? colors.label : getChainColor(scene.chains[i]!.color));
  const picked = scene.picked === null ? undefined : scene.chains[scene.picked];
  if (picked) tint(picked.panels, colorOf(scene.picked!), 0.14, 'solid');
  if (picked && scene.drawing) tint(scene.drawing, colorOf(scene.picked!), 0.3, 'dashed');

  // ---------- Where the labels go ----------
  const lineWidth = 4 * clampScale(scale, 0.5, 1.25);
  const arrowSize = clampScale(scale, 0.6, 1.25);
  const shapes = scene.chains.map((chain) => getChainShape(layout, chain.panels, chain.endLabel !== null));
  // The picked chain goes last, on top; its labels get their places first
  const order = shapes.map((_, i) => i).sort((a, b) => Number(a === scene.picked) - Number(b === scene.picked));
  const priority = shapes.map((_, i) => i).sort((a, b) => Number(b === scene.picked) - Number(a === scene.picked));
  const { labels, gaps, hiddenLabels, hiddenLengths } = placeAll();
  const fade = (i: number) => (picked && i !== scene.picked ? 0.35 : 1);

  // How far the labels reach beyond each edge of the grid
  const beyond: Record<Side, number> = { top: 0, bottom: 0, left: 0, right: 0 };
  for (const { label, rect } of labels) {
    if (label.side === 'top') beyond.top = Math.max(beyond.top, view.y - rect.y);
    if (label.side === 'left') beyond.left = Math.max(beyond.left, view.x - rect.x);
    if (label.side === 'bottom') beyond.bottom = Math.max(beyond.bottom, rect.y + rect.height - view.y - layout.rows * cellH);
    if (label.side === 'right') beyond.right = Math.max(beyond.right, rect.x + rect.width - view.x - layout.cols * cellW);
  }
  if (!labelled) drawEdgeNumbers(beyond.top, beyond.left);
  const units = getUnitGroups(layout, scene.chains);
  if (units) drawUnits(units);

  // ---------- Chains ----------
  for (const i of order) {
    const shape = shapes[i];
    if (!shape) continue;
    const color = colorOf(i);
    ctx.globalAlpha = fade(i);
    const own = gaps.filter(({ gap }) => gap.chain === i);
    drawLine(shape, i, color, own.map(({ gap }) => gap.step));
    if (cellW >= ARROW_MIN_PX) {
      ctx.fillStyle = color;
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 1;
      const dashed = new Set(own.map(({ gap }) => gap.step));
      shape.arrows.forEach((arrow, step) => {
        const { x, y } = toScreen(arrow);
        if (!dashed.has(step) && isVisible(x, y, 20)) drawArrow(ctx, x, y, arrow.angle, arrowSize);
      });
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
  // Figures and labels above all lines
  for (const { gap, rect } of gaps) {
    if (!rect) continue;
    ctx.globalAlpha = fade(gap.chain);
    drawLength(gap.text, rect);
  }
  const boxes: LabelBox[] = [];
  for (const i of order) {
    // The other labels stay readable while a chain is picked, only its line stands out
    ctx.globalAlpha = picked && i !== scene.picked ? 0.7 : 1;
    for (const { label, rect } of labels) if (label.chain === i) drawLabel(label, rect);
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
  return { boxes, hiddenLabels, hiddenLengths };

  /** Width of the pill of a text at full size. */
  function textWidth(text: string): number {
    ctx.font = `600 ${LABEL_FONT_PX}px ${FONT}`;
    return Math.max(36, ctx.measureText(text).width + 14);
  }

  /** A place for every label and jumper figure, or none where there is no room for it. */
  function placeAll() {
    const texts = scene.chains.flatMap(({ label, endLabel, loose }) =>
      loose ? [NO_PORT] : endLabel === null ? [label] : [label, endLabel]);
    const widest = texts.reduce((max, text) => Math.max(max, textWidth(text)), 0);
    const widestShort = texts.reduce((max, text) => Math.max(max, textWidth(shortText(text))), 0);
    const sizes = sizeLabels({ width: cellW, height: cellH }, clampScale(scale, 0.8, 1.25), widest, widestShort);

    const requests: LabelRequest[] = [];
    const wanted: Label[] = [];
    const ends: Obstacle[] = [];
    let hidden = false;
    const around = (owner: number, { x, y }: Point, side: number) =>
      ends.push({ owner, rect: { x: x - side / 2, y: y - side / 2, width: side, height: side } });

    for (const i of priority) {
      const shape = shapes[i];
      if (!shape) continue;
      const chain = scene.chains[i]!;
      around(i, toScreen(shape.panels[0]!), 8);
      around(i, toScreen(shape.panels[shape.panels.length - 1]!), Math.max(12, 14 * arrowSize));
      const sought = [
        { anchor: shape.start, text: chain.loose ? NO_PORT : chain.label, key: chain.panels[0]!, end: false },
        { anchor: shape.end, text: chain.endLabel, key: chain.panels[chain.panels.length - 1]!, end: true },
      ];
      for (const { anchor, text, key, end } of sought) {
        if (!anchor || text === null) continue;
        const { side } = anchor;
        const fitted = side === 'inside' ? sizes.inside : side === 'top' || side === 'bottom' ? sizes.row : sizes.side;
        if (!fitted) {
          hidden = true;
          continue;
        }
        // The size is one for all; a text that still fits its panel keeps what follows the space
        const shown = fitted.short && textWidth(text) * fitted.scale > cellW - 1 ? shortText(text) : text;
        const width = textWidth(shown) * fitted.scale;
        const height = LABEL_HEIGHT * fitted.scale;
        wanted.push({ chain: i, end, side, text: shown, scale: fitted.scale, upright: fitted.upright });
        const box = fitted.upright ? { width: height, height: width } : { width, height };
        requests.push({ owner: i, candidates: candidates(anchor, key, box) });
      }
    }

    const lengths: Gap[] = [];
    if (scene.screen.removedPanels.length > 0) {
      for (const i of priority) {
        const chain = scene.chains[i]!;
        const shape = shapes[i];
        if (!shape) continue;
        for (const jumper of findJumpers(chain.panels, scene.screen, mask)) {
          if (!jumper.crossesGap) continue;
          const step = chain.panels.indexOf(jumper.to) - 1;
          lengths.push({ chain: i, step, text: formatJumperLength(jumper.lengthMm) });
        }
      }
    }
    ctx.font = `600 11px ${FONT}`;
    // The figure of a jumper stays within its panel or its own length
    const figures: (Gap & { request: number | null })[] = lengths.map((gap) => {
      const points = shapes[gap.chain]!.panels;
      const a = toScreen(points[gap.step]!);
      const b = toScreen(points[gap.step + 1]!);
      const width = ctx.measureText(gap.text).width + 8;
      const fits = width <= Math.max(cellW - 2, Math.abs(b.x - a.x) - 8) && 16 <= Math.max(cellH - 2, Math.abs(b.y - a.y) - 8);
      if (!fits) return { ...gap, request: null };
      const rect = { x: (a.x + b.x - width) / 2, y: (a.y + b.y) / 2 - 8, width, height: 16 };
      requests.push({ owner: gap.chain, candidates: [rect] });
      return { ...gap, request: requests.length - 1 };
    });

    const places = placeLabels(requests, ends);
    const found = wanted.flatMap((label, n) => {
      const rect = places[n];
      return rect ? [{ label, rect }] : [];
    });
    const shown = figures.map(({ request, ...gap }) => ({ gap, rect: request === null ? null : places[request]! }));
    return {
      labels: found,
      gaps: shown,
      hiddenLabels: hidden || found.length < wanted.length,
      hiddenLengths: shown.some(({ rect }) => !rect),
    };
  }

  /** Where a label may stand: one outside the grid keeps clear of it at any zoom. */
  function candidates(anchor: ChainAnchor, key: PanelKey, { width, height }: { width: number; height: number }): Rect[] {
    const point = toScreen(anchor);
    const at = (x: number, y: number) => ({ x: x - width / 2, y: y - height / 2, width, height });
    switch (anchor.side) {
      case 'top': {
        const y = Math.min(point.y, view.y - height / 2 - 4);
        return LEVELS.map((level) => at(point.x, y - level * (height + 2)));
      }
      case 'bottom': {
        const y = Math.max(point.y, view.y + layout.height * scale + height / 2 + 4);
        return LEVELS.map((level) => at(point.x, y + level * (height + 2)));
      }
      case 'left': {
        const x = Math.min(point.x, view.x - width / 2 - 4);
        return LEVELS.map((level) => at(x - level * (width + 2), point.y));
      }
      case 'right': {
        const x = Math.max(point.x, view.x + layout.width * scale + width / 2 + 4);
        return LEVELS.map((level) => at(x + level * (width + 2), point.y));
      }
      default: {
        // Below the chain point, else above it
        const middle = toScreen(getChainPoint(layout, key)).y;
        return [at(point.x, point.y), at(point.x, 2 * middle - point.y)];
      }
    }
  }

  function drawLabel({ chain: i, end, text, scale: k, upright }: Label, rect: Rect) {
    boxes.push({ chain: i, end, ...rect });
    if (!isVisible(rect.x, rect.y, Math.max(rect.width, rect.height))) return;
    const width = upright ? rect.height : rect.width;
    const height = upright ? rect.width : rect.height;
    const color = colorOf(i);
    const over = scene.chains[i]!.level === 'over';
    ctx.save();
    ctx.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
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
    ctx.font = `600 ${LABEL_FONT_PX * k}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 1);
    ctx.restore();
  }

  /** The line of a chain, from the label at its start to the one at its end; `dashed` steps cross removed panels. */
  function drawLine(shape: ChainShape, i: number, color: string, dashed: readonly number[]) {
    const points = shape.panels.map(toScreen);
    // A lead goes out to a label beside the screen
    const lead = (end: boolean) => {
      const found = labels.find(({ label }) => label.chain === i && label.end === end && label.side !== 'inside');
      return found && { x: found.rect.x + found.rect.width / 2, y: found.rect.y + found.rect.height / 2 };
    };
    const from = lead(false);
    const to = lead(true);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (scene.chains[i]!.loose) ctx.setLineDash([12, 8]);
    ctx.beginPath();
    if (from) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(points[0]!.x, points[0]!.y);
    } else ctx.moveTo(points[0]!.x, points[0]!.y);
    for (let p = 1; p < points.length; p++) {
      if (dashed.includes(p - 1)) ctx.moveTo(points[p]!.x, points[p]!.y);
      else ctx.lineTo(points[p]!.x, points[p]!.y);
    }
    if (to) ctx.lineTo(to.x, to.y);
    // A thin edge of the background, so that of two crossing lines one is seen to lie over the other
    ctx.strokeStyle = colors.background;
    ctx.lineWidth = lineWidth + 2;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    ctx.setLineDash([7, 7]);
    for (const step of dashed) {
      ctx.beginPath();
      ctx.moveTo(points[step]!.x, points[step]!.y);
      ctx.lineTo(points[step + 1]!.x, points[step + 1]!.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawLength(text: string, { x, y, width, height }: Rect) {
    ctx.font = `600 11px ${FONT}`;
    ctx.fillStyle = colors.background;
    roundRect(ctx, x, y, width, height, 3);
    ctx.fill();
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y + height / 2 + 1);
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

  /** A bracket with the name over (or beside) what each unit feeds, and a dashed line from one unit to the next. */
  function drawUnits({ axis, groups }: UnitGroups) {
    const columns = axis === 'columns';
    const cell = columns ? cellW : cellH;
    const start = columns ? view.x : view.y;
    // The bracket stands outside the labels and the numbers of its side
    const across = columns
      ? view.y - beyond.top - (labelled ? 0 : 15) - 12
      : view.x - beyond.left - (labelled ? 0 : 22) - 12;
    const line = (from: Point, ...to: Point[]) => {
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      for (const point of to) ctx.lineTo(point.x, point.y);
      ctx.stroke();
    };
    const point = (along: number, at: number): Point => (columns ? { x: along, y: at } : { x: at, y: along });

    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = 1;
    groups.forEach(({ unit, from, to }, i) => {
      const a = start + (from - 1) * cell + 2;
      const b = start + to * cell - 2;
      ctx.strokeStyle = colors.label;
      line(point(a, across + 6), point(a, across), point(b, across), point(b, across + 6));
      const letter = getUnitLetter(unit);
      const name = [`Unit ${letter}`, letter].find((text) => ctx.measureText(text).width <= b - a + 4);
      if (name) {
        ctx.fillStyle = colors.text;
        ctx.save();
        const middle = point((a + b) / 2, across - 5);
        ctx.translate(middle.x, middle.y);
        if (!columns) ctx.rotate(-Math.PI / 2);
        ctx.fillText(name, 0, 0);
        ctx.restore();
      }
      const previous = groups[i - 1];
      if (!previous) return;
      const between = start + ((previous.to + from - 1) / 2) * cell;
      const far = columns
        ? view.y + layout.rows * cellH + beyond.bottom + 4
        : view.x + layout.cols * cellW + beyond.right + 4;
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = colors.text;
      ctx.setLineDash([4, 4]);
      line(point(between, across - 18), point(between, far));
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    });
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
