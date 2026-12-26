/**
 * PNG of the cabling plans: one picture per screen, of the mode and the side on show. The drawing of the printed
 * pages, whole and large, under a header that says what it is and from where it is seen.
 */
import { wrapText } from '../../services/pdfPages/sheet';
import type { CablingMode, CablingSetup } from '../../types/cabling';
import type { PatternConfig } from '../../types/pattern';
import { releaseCanvas } from '../drawProjection';
import {
  canvasToPngBlob, createDrawingCanvas, downloadBatch, sanitizeFileNamePart, uniquePngNames,
} from '../exportPng';
import { getExportTargets } from '../exportTargets';
import { cutToBytes, formatCount } from '../names';
import type { Units } from '../units';
import { getFullWindow, getStageLayout } from './layout';
import { getDrawingMarks, getLargestScale, getMinCell, getPrintScene, groupMessages } from './print';
import { drawCablingDrawing } from './printImage';
import { getScreenCablingState, type ScreenCablingState } from './screenState';
import { formatDrawingLegend, formatViewNote, PRINT_NOTICE } from './text';
import type { StageSide } from './ui';

/** Longest side of the drawing: still sharp on A3. */
const MAX_SIDE = 8000;
/** Panels of a picture are drawn at least this high, so that labels find their usual places. */
const PNG_CELL_HEIGHT = 24;

export interface CablingExportPlan {
  /** The picked screens that have chains in the mode on show. */
  targets: PatternConfig[];
  label: string;
  /** Why there is nothing to export. */
  reason?: string;
}

/** What the export button of the Cabling view saves: the checked screens, or the one on show. */
export function getCablingExportPlan(
  screens: readonly PatternConfig[],
  cabling: CablingSetup,
  mode: CablingMode,
  checked: readonly string[],
  activeId: string,
): CablingExportPlan {
  const checkedIds = new Set(checked);
  const picked = getExportTargets(
    screens,
    (s) => checkedIds.has(s.id),
    (s) => s.id === activeId,
  );
  const targets = picked.filter((s) => getScreenCablingState(screens, cabling, s, mode).chains.length > 0);
  const [first] = picked;
  const label =
    picked.length === 1 ? `Export ${first!.screenName || 'Untitled'} ${mode}`
    : `Export ${formatCount(targets.length || picked.length, 'screen')} ${mode}`;
  const nothing = picked.length === 1 ? `This screen has no ${mode} routing yet` : `No checked screen has ${mode} routing yet`;
  return { targets, label, reason: targets.length === 0 ? nothing : undefined };
}

// The same limit as for the names of output maps, so that the mode, the side and a suffix are never cut off
const SCREEN_NAME_BYTES = 160;

/** Cabling-{screen}-{data|power}-{front|rear}, one per screen, without collisions. */
export function cablingFileNames(screens: readonly PatternConfig[], mode: CablingMode, side: StageSide): string[] {
  return uniquePngNames(
    screens.map((s) =>
      ['Cabling', cutToBytes(sanitizeFileNamePart(s.screenName, 'screen'), SCREEN_NAME_BYTES), mode, side].join('-'),
    ),
  );
}

export interface CablingPngText {
  title: string;
  /** "REAR VIEW" or "FRONT VIEW", boxed. */
  view: string;
  lines: { text: string; bold?: boolean }[];
}

/** The picture of a screen: the whole of it in one piece, since a picture can be zoomed; nothing is split. */
export function getCablingPngScene(state: ScreenCablingState, side: StageSide, units: Units) {
  const layout = getStageLayout(state.screen, side === 'rear');
  const all = { chains: state.chains.map((_, i) => i), brief: false };
  const scene = getPrintScene(state, layout, all, getFullWindow(layout), units);
  // No list goes with the picture: the panels are drawn large enough for all that the labels say
  const cell = getMinCell(state.chains, false);
  const scale = getLargestScale(layout.cellHeight, { ...cell, height: Math.max(cell.height, PNG_CELL_HEIGHT) });
  return { layout, scene, scale };
}

/** The words above the drawing. */
export function getCablingPngText(
  state: ScreenCablingState,
  mode: CablingMode,
  side: StageSide,
  units: Units,
): CablingPngText {
  const { screen, messages, unconnected } = state;
  const { layout, scene } = getCablingPngScene(state, side, units);
  const legend = formatDrawingLegend(mode, getDrawingMarks(scene, layout));
  const grouped = groupMessages(messages);
  // Errors first, then warnings, so that they are read before the words about the drawing
  const errors = [
    ...grouped.filter((m) => m.tone === 'error').map((m) => `Error: ${m.text}`),
    ...(unconnected.length > 0 ? [`Not connected: ${formatCount(unconnected.length, 'panel')}.`] : []),
  ];
  return {
    title: `${screen.screenName || 'Untitled'} - ${mode === 'data' ? 'Data' : 'Power'} cabling`,
    view: side === 'rear' ? 'REAR VIEW' : 'FRONT VIEW',
    lines: [
      ...errors.map((text) => ({ text, bold: true })),
      ...grouped.filter((m) => m.tone !== 'error').map((m) => ({ text: `Warning: ${m.text}` })),
      { text: formatViewNote(side === 'rear') },
      { text: legend },
      ...(mode === 'power' ? [{ text: PRINT_NOTICE, bold: true }] : []),
    ],
  };
}

const FONT = '"Inter Variable", "Segoe UI", system-ui, sans-serif';

async function renderCablingBlob(
  screens: readonly PatternConfig[],
  cabling: CablingSetup,
  screen: PatternConfig,
  mode: CablingMode,
  side: StageSide,
  units: Units,
): Promise<Blob> {
  const state = getScreenCablingState(screens, cabling, screen, mode);
  const { layout, scene, scale } = getCablingPngScene(state, side, units);
  await document.fonts.load(`600 12px ${FONT}`);
  // The progress of the export is painted before the drawing holds the thread
  await new Promise((resolve) => setTimeout(resolve, 0));
  const drawing = drawCablingDrawing(scene, layout, scale, MAX_SIDE);
  const { title, view, lines } = getCablingPngText(state, mode, side, units);

  const art = drawing.canvas;
  // The text is sized for the whole picture fitted on a sheet: a tall screen must not get tiny words
  const reference = Math.max(art.width, art.height * Math.SQRT2);
  const size = Math.round(Math.max(20, reference / 90));
  const width = Math.round(Math.max(art.width, reference * 0.6, 1200));
  const pad = size;

  const measureCtx = createDrawingCanvas(1, 1).ctx;
  const measure = (text: string, fontSize: number, bold: boolean) => {
    measureCtx.font = `${bold ? 600 : 400} ${fontSize}px ${FONT}`;
    return measureCtx.measureText(text).width;
  };
  const wrapped = lines.flatMap((line) =>
    wrapText(measure, line.text, width - 2 * pad, size, line.bold ?? false).map((text) => ({ ...line, text })),
  );
  const titleSize = size * 2;
  const viewW = measure(view, size * 1.3, true) + size;
  const titleLines = wrapText(measure, title, width - 3 * pad - viewW, titleSize, true);
  const lineH = Math.round(size * 1.4);
  const headH = pad + titleLines.length * Math.round(titleSize * 1.2) + wrapped.length * lineH + pad;

  const { canvas, ctx } = createDrawingCanvas(width, headH + art.height + pad);
  try {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'top';
    let y = pad;
    ctx.fillStyle = '#111827';
    ctx.font = `600 ${titleSize}px ${FONT}`;
    for (const line of titleLines) {
      ctx.fillText(line, pad, y);
      y += Math.round(titleSize * 1.2);
    }
    // The side is boxed at the top right: front and rear must not be mixed up
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = Math.max(2, size / 8);
    ctx.strokeRect(width - pad - viewW, pad, viewW, size * 2);
    ctx.font = `600 ${size * 1.3}px ${FONT}`;
    ctx.fillText(view, width - pad - viewW + size / 2, pad + size * 0.35);
    for (const line of wrapped) {
      // Errors are bold, not red: the picture may be printed without colors
      ctx.font = `${line.bold ? 600 : 400} ${size}px ${FONT}`;
      ctx.fillText(line.text, pad, y);
      y += lineH;
    }
    ctx.drawImage(art, Math.round((width - art.width) / 2), headH);
    return await canvasToPngBlob(canvas);
  } finally {
    releaseCanvas(art);
    releaseCanvas(canvas);
  }
}

/** One PNG per screen; a failing one does not stop the batch. False when the save dialog was cancelled. */
export function downloadCablingPng(
  screens: readonly PatternConfig[],
  cabling: CablingSetup,
  targets: readonly PatternConfig[],
  mode: CablingMode,
  side: StageSide,
  units: Units,
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const names = cablingFileNames(targets, mode, side);
  return downloadBatch(
    targets.map((screen, i) => ({
      fileName: names[i]!,
      label: screen.screenName || 'Untitled',
      render: () => renderCablingBlob(screens, cabling, screen, mode, side, units),
    })),
    onProgress,
  );
}
