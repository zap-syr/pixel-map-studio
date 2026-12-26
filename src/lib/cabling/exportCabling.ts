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
import { findJumpers } from './grid';
import { getStageLayout } from './layout';
import { getPrintScene } from './print';
import { drawCablingDrawing } from './printImage';
import { getScreenCablingState, type ScreenCablingState } from './screenState';
import { formatDrawingLegend, formatViewNote, PRINT_NOTICE } from './text';
import type { StageSide } from './ui';

/** Longest side of the drawing: still sharp on A3. */
const MAX_SIDE = 8000;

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
  lines: { text: string; bold?: boolean; error?: boolean }[];
}

/** The words above the drawing. */
export function getCablingPngText(state: ScreenCablingState, mode: CablingMode, side: StageSide): CablingPngText {
  const { screen, chains, messages, unconnected } = state;
  const legend = formatDrawingLegend({
    mode,
    backup: chains.some((c) => c.endLabel !== null),
    gaps: chains.some((c) => findJumpers(c.panels, screen).some((j) => j.crossesGap)),
    unconnected: unconnected.length > 0,
    otherUnits: false,
  });
  return {
    title: `${screen.screenName || 'Untitled'} - ${mode === 'data' ? 'Data' : 'Power'} cabling`,
    view: side === 'rear' ? 'REAR VIEW' : 'FRONT VIEW',
    lines: [
      { text: formatViewNote(side === 'rear') },
      { text: legend },
      ...messages.map((m) => ({
        text: `${m.tone === 'error' ? 'Error' : 'Warning'}: ${m.text}`,
        error: m.tone === 'error',
      })),
      ...(unconnected.length > 0
        ? [{ text: `Not connected: ${formatCount(unconnected.length, 'panel')}.`, error: true }]
        : []),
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
): Promise<Blob> {
  const state = getScreenCablingState(screens, cabling, screen, mode);
  const layout = getStageLayout(screen, side === 'rear');
  // The whole screen in one piece: a picture can be zoomed, so nothing is split
  const section = { unit: null, chains: state.chains.map((_, i) => i), windows: [], inline: true };
  const window = { fromCol: 1, toCol: layout.cols, fromRow: 1, toRow: layout.rows };
  await document.fonts.load(`600 12px ${FONT}`);
  const drawing = drawCablingDrawing(getPrintScene(state, layout, section, window), layout, 1, MAX_SIDE);
  const { title, view, lines } = getCablingPngText(state, mode, side);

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
      ctx.font = `${line.bold ? 600 : 400} ${size}px ${FONT}`;
      ctx.fillStyle = line.error ? '#b91c1c' : '#111827';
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
  onProgress?: (done: number, total: number) => void,
): Promise<boolean> {
  const names = cablingFileNames(targets, mode, side);
  return downloadBatch(
    targets.map((screen, i) => ({
      fileName: names[i]!,
      label: screen.screenName || 'Untitled',
      render: () => renderCablingBlob(screens, cabling, screen, mode, side),
    })),
    onProgress,
  );
}
