import { sanitizeFileNamePart } from '../lib/exportPng';
import { getPhysicalSizeM, getTotalResolution } from '../lib/calc';
import { getProjectorName, getSurfaceMetrics, getThrowDistance } from '../lib/projection';
import { formatDecimal } from '../lib/projectionLayout';
import { describeImageSize, getSeamParts } from '../lib/projectorText';
import { formatMetersShort, formatPixelMm } from '../lib/surfaceText';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { DeliverySpec, DeliverySpecField, PdfExportOptions, PdfPaperSize, PdfProjectMetadata } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';

/** Landscape page sizes in PDF points. */
const PAGE_SIZES_PT: Record<PdfPaperSize, { width: number; height: number }> = {
  A4: { width: 841.89, height: 595.28 },
  A3: { width: 1190.55, height: 841.89 },
};

export const SCREENS_PER_PAGE_CHOICES = [2, 3, 4] as const;

/** Long side of the images placed into the PDF, so the file stays small. */
const PRINT_IMAGE_SIDE: Record<PdfPaperSize, number> = { A4: 2500, A3: 3500 };

export function getPageSize(paper: PdfPaperSize): { width: number; height: number } {
  return PAGE_SIZES_PT[paper];
}

/** Scale of all page geometry relative to A4 (margins, fonts, title block). */
export function getPageScale(paper: PdfPaperSize): number {
  return PAGE_SIZES_PT[paper].width / PAGE_SIZES_PT.A4.width;
}

export function getPrintImageSide(paper: PdfPaperSize): number {
  return PRINT_IMAGE_SIDE[paper];
}

export function mmToPt(mm: number): number {
  return (mm * 72) / 25.4;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Empty metadata: today's date, version 1.0, project name taken from the project. */
export function createDefaultPdfMetadata(projectName = '', now = new Date()): PdfProjectMetadata {
  return { projectName, venue: '', drawnBy: '', date: formatIsoDate(now), version: '1.0', companyName: '' };
}

/** PixelMap-{projectName}-v{version}.pdf with characters unsafe for file names replaced. */
export function pdfFileName(meta: Pick<PdfProjectMetadata, 'projectName' | 'version'>): string {
  // Dots stay in the version (1.2), everything else unsafe becomes "_"
  const version = meta.version.trim().replace(/[^\p{L}\p{N}._-]+/gu, '_') || '1.0';
  return `PixelMap-${sanitizeFileNamePart(meta.projectName, 'project')}-v${version}.pdf`;
}

/** One page of the document, before it is turned into pdfmake content. */
export type PdfPagePlan =
  | { kind: 'screens'; screens: PatternConfig[] }
  | { kind: 'canvas'; canvas: CanvasProject }
  | { kind: 'surface'; surface: SurfaceConfig }
  | { kind: 'spec' };

/** Arrangement of several screens on one page. */
export interface ScreenGrid {
  cols: number;
  rows: number;
  /** Where the parameters of a screen go: to the right of its image or below it. */
  params: 'side' | 'below';
}

export function getScreenGrid(screensPerPage: number): ScreenGrid {
  if (screensPerPage >= 4) return { cols: 2, rows: 2, params: 'below' };
  if (screensPerPage === 3) return { cols: 1, rows: 3, params: 'side' };
  return { cols: 1, rows: 2, params: 'side' };
}

export function normalizeScreensPerPage(value: number | undefined): number {
  return value === 3 || value === 4 ? value : 2;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

/**
 * Splits the selected content into pages, in the order of the project lists: first the pages
 * with screens (grouped by the layout), then one page per selected canvas, one per selected
 * surface, then the delivery specification.
 */
export function planPdfPages(
  options: Pick<
    PdfExportOptions,
    | 'layoutMode'
    | 'screensPerPage'
    | 'selectedScreenIds'
    | 'selectedCanvasIds'
    | 'selectedSurfaceIds'
    | 'includeDeliverySpec'
  >,
  patterns: readonly PatternConfig[],
  canvases: readonly CanvasProject[],
  surfaces: readonly SurfaceConfig[],
): PdfPagePlan[] {
  const pages: PdfPagePlan[] = [];
  const selectedScreens = new Set(options.selectedScreenIds);
  const screens = patterns.filter((p) => selectedScreens.has(p.id));
  const perPage = options.layoutMode === 'single_per_page' ? 1 : normalizeScreensPerPage(options.screensPerPage);
  for (const group of chunk(screens, perPage)) pages.push({ kind: 'screens', screens: group });

  const selectedCanvases = new Set(options.selectedCanvasIds);
  for (const canvas of canvases) if (selectedCanvases.has(canvas.id)) pages.push({ kind: 'canvas', canvas });

  const selectedSurfaces = new Set(options.selectedSurfaceIds);
  for (const surface of surfaces) if (selectedSurfaces.has(surface.id)) pages.push({ kind: 'surface', surface });

  if (options.includeDeliverySpec && pages.length > 0) pages.push({ kind: 'spec' });
  return pages;
}

const REQUIRED_METADATA = {
  projectName: 'Enter the project name.',
  drawnBy: 'Enter who drew the document (Drawn by).',
  version: 'Enter the version.',
} as const;

export type RequiredMetadata = keyof typeof REQUIRED_METADATA;

/** Title block fields that must be filled in and are still blank. */
export function getMissingMetadata(meta: PdfExportOptions['metadata']): RequiredMetadata[] {
  return (Object.keys(REQUIRED_METADATA) as RequiredMetadata[]).filter((key) => !meta[key].trim());
}

/** Problems that prevent the export, as messages for the user. */
export function validatePdfOptions(
  options: PdfExportOptions,
  patterns: readonly PatternConfig[],
  canvases: readonly CanvasProject[],
  surfaces: readonly SurfaceConfig[],
): string[] {
  const errors: string[] = getMissingMetadata(options.metadata).map((key) => REQUIRED_METADATA[key]);

  const content = planPdfPages({ ...options, includeDeliverySpec: false }, patterns, canvases, surfaces);
  if (content.length === 0) errors.push('Select at least one screen, canvas or surface.');
  for (const page of content) {
    if (page.kind === 'canvas' && page.canvas.items.length === 0) {
      errors.push(`The canvas "${page.canvas.name}" is empty.`);
    }
  }
  return errors;
}

/** Printable parameters of a screen, used in the tables of the document. */
export interface ScreenSpec {
  name: string;
  size: string;
  panelSize: string;
  panelResolution: string;
  configuration: string;
  resolution: string;
}

export function getScreenSpec(p: PatternConfig): ScreenSpec {
  const meters = getPhysicalSizeM(p);
  const res = getTotalResolution(p);
  const mm = (value: number) => +value.toFixed(1);
  return {
    name: p.screenName || 'Untitled',
    size: `${+meters.width.toFixed(3)} x ${+meters.height.toFixed(3)} m (${mm(p.cols * p.physicalWidthMm)} x ${mm(p.rows * p.physicalHeightMm)} mm)`,
    panelSize: `${p.physicalWidthMm} x ${p.physicalHeightMm} mm`,
    panelResolution: `${p.panelResX} x ${p.panelResY} px`,
    configuration: `${p.cols} x ${p.rows}`,
    resolution: `${res.width} x ${res.height} px`,
  };
}

/** Printable parameters of a surface; the numbers and their formatting are the ones of the app. */
export interface SurfaceSpec {
  name: string;
  size: string;
  resolution: string;
  pixelSize: string;
  /** Null for a surface that is not split between projectors. */
  projectors: {
    grid: string;
    overlap: string;
    imageSize: string;
    throwRatio: string;
    distance: string;
    /** "Blend", or "Overlap" while the ramps are off, as in the Projectors view. */
    seamTitle: string;
    rows: Array<{ name: string; resolution: string; position: string; seam: string }>;
  } | null;
}

export function getSurfaceSpec(s: SurfaceConfig): SurfaceSpec {
  const metrics = getSurfaceMetrics(s);
  return {
    name: s.name || 'Untitled',
    size: `${formatDecimal(s.widthM)} x ${formatDecimal(s.heightM)} m`,
    resolution: `${metrics.width} x ${metrics.height} px`,
    pixelSize: `${formatPixelMm(metrics.mPerPx)} mm`,
    projectors: metrics.simple
      ? null
      : {
          grid: `${metrics.across} x ${metrics.down}`,
          overlap: `${+(metrics.overlap * 100).toFixed(1)}%`,
          imageSize: describeImageSize(metrics),
          throwRatio: `${+s.throwRatio.toFixed(2)} : 1`,
          distance: `${formatMetersShort(getThrowDistance(s, metrics))} m`,
          seamTitle: s.blendRamps ? 'Blend' : 'Overlap',
          rows: metrics.crops.map((crop) => ({
            name: getProjectorName(s, crop.index),
            resolution: `${crop.width} x ${crop.height} px`,
            position: `x ${crop.x}, y ${crop.y}`,
            seam: getSeamParts(metrics, crop).join(', ') || '-',
          })),
        },
  };
}

/** Key of a surface in the image map: a project file may give a surface the id of a screen or canvas. */
export function surfaceImageId(id: string): string {
  return `surface:${id}`;
}

/** Fields that go into the PDF: enabled and not empty. */
export function getEnabledSpecFields(spec: DeliverySpec): DeliverySpecField[] {
  return spec.fields.filter((f) => f.enabled && (f.value.trim() !== '' || (f.url ?? '').trim() !== ''));
}
