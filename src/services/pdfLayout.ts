import { getCablingEntries } from '../lib/cabling/print';
import { sanitizeFileNamePart } from '../lib/exportPng';
import { DEFAULT_PDF_NAME, fillTemplate } from '../lib/nameTemplate';
import { CONTENT_REQUEST } from '../lib/pdfContent';
import { getPhysicalSizeM, getTotalResolution } from '../lib/calc';
import { getProjectorName, getSurfaceMetrics, getThrowDistance } from '../lib/projection';
import { formatDecimal } from '../lib/projectionLayout';
import { describeImageSize, getSeamParts } from '../lib/projectorText';
import { formatMetersShort, formatPixelMm } from '../lib/surfaceText';
import type { CablingMode, CablingSetup } from '../types/cabling';
import type { CanvasProject } from '../types/canvas';
import type { CustomPage } from '../types/customPage';
import type { OutputMap } from '../types/outputMap';
import type { PatternConfig } from '../types/pattern';
import type { DeliverySpec, DeliverySpecField, PdfExportOptions, PdfPaperSize, PdfProjectMetadata } from '../types/pdf';
import type { SurfaceConfig } from '../types/surface';

/** Landscape page sizes in PDF points. */
const PAGE_SIZES_PT: Record<PdfPaperSize, { width: number; height: number }> = {
  A4: { width: 841.89, height: 595.28 },
  A3: { width: 1190.55, height: 841.89 },
};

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

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const DEFAULT_NOTICE =
  'This drawing is the property of {company}. It may not be copied, reproduced or disclosed without written ' +
  'consent. It is for reference only and subject to approval. All work must follow local safety and building ' +
  'regulations.';

/** Empty metadata: today's date, version 1.0, project name taken from the project. */
export function createDefaultPdfMetadata(projectName = '', now = new Date()): PdfProjectMetadata {
  return {
    projectName,
    client: '',
    venue: '',
    drawnBy: '',
    date: formatIsoDate(now),
    version: '1.0',
    companyName: '',
    notice: DEFAULT_NOTICE,
  };
}

/**
 * The percent encoded ASCII form of an http or https address, the only kind that becomes a link; null for
 * anything else. PDF link annotations cannot carry other characters.
 */
export function getWebLink(address: string): string | null {
  try {
    const url = new URL(address.trim());
    // Chrome percent encodes a space or the like in the host instead of refusing the address
    if (url.hostname.includes('%')) return null;
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Why an address is not printed; null for a usable or an empty one. */
export function getAddressProblem(address: string): string | null {
  const trimmed = address.trim();
  if (!trimmed || getWebLink(trimmed)) return null;
  return /^https?:/i.test(trimmed)
    ? 'Not printed: this is not a valid address'
    : 'Not printed: the address must start with http:// or https://';
}

/**
 * The PDF name of the template of the settings, "ScreenMap-{project}-v{version}" without one, with characters unsafe
 * for file names replaced. `{date}` is the date of the document.
 */
export function pdfFileName(
  meta: Pick<PdfProjectMetadata, 'projectName' | 'version'> & Partial<Pick<PdfProjectMetadata, 'companyName' | 'date'>>,
  template = DEFAULT_PDF_NAME,
): string {
  const name = fillTemplate(template, {
    project: sanitizeFileNamePart(meta.projectName, 'project'),
    // Dots stay in the version (1.2), everything else unsafe becomes "_"
    version: meta.version.trim().replace(/[^\p{L}\p{N}._-]+/gu, '_') || '1.0',
    company: sanitizeFileNamePart(meta.companyName ?? '', 'company'),
    date: sanitizeFileNamePart(meta.date ?? '', formatIsoDate(new Date())),
  });
  return `${name}.pdf`;
}

/** One page of the document, before it is turned into pdfmake content. */
export type PdfPagePlan =
  | { kind: 'cover' }
  | { kind: 'screens'; screens: PatternConfig[] }
  | { kind: 'canvas'; canvas: CanvasProject }
  | { kind: 'cabling'; screen: PatternConfig; mode: CablingMode }
  | { kind: 'outputs'; map: OutputMap }
  | { kind: 'surface'; surface: SurfaceConfig }
  | { kind: 'custom'; page: CustomPage }
  | { kind: 'spec' };

export function normalizeScreensPerPage(value: number | undefined): number {
  return value === 3 || value === 4 ? value : 2;
}

function chunk<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

type ContentOptions = Pick<
  PdfExportOptions,
  | 'layoutMode'
  | 'screensPerPage'
  | 'selectedScreenIds'
  | 'selectedCanvasIds'
  | 'selectedCablingIds'
  | 'selectedOutputMapIds'
  | 'selectedSurfaceIds'
  | 'selectedPageIds'
>;

/**
 * The pages of the selected content, in the order of the project lists: first the pages with screens (grouped
 * by the layout), then one per selected canvas, the cabling plans, the pages of each selected output map, one per
 * surface and custom page. A custom page without a picture, a map without outputs and a plan without chains are
 * left out.
 */
export function planContentPages(
  options: ContentOptions,
  patterns: readonly PatternConfig[],
  canvases: readonly CanvasProject[],
  surfaces: readonly SurfaceConfig[],
  customPages: readonly CustomPage[] = [],
  outputMaps: readonly OutputMap[] = [],
  cabling?: CablingSetup,
): PdfPagePlan[] {
  const pages: PdfPagePlan[] = [];
  const selectedScreens = new Set(options.selectedScreenIds);
  const screens = patterns.filter((p) => selectedScreens.has(p.id));
  const perPage = options.layoutMode === 'single_per_page' ? 1 : normalizeScreensPerPage(options.screensPerPage);
  for (const group of chunk(screens, perPage)) pages.push({ kind: 'screens', screens: group });

  const selectedCanvases = new Set(options.selectedCanvasIds);
  for (const canvas of canvases) if (selectedCanvases.has(canvas.id)) pages.push({ kind: 'canvas', canvas });

  if (cabling && options.selectedCablingIds.length > 0) {
    const selectedPlans = new Set(options.selectedCablingIds);
    for (const { id, screenId, mode } of getCablingEntries(patterns, cabling)) {
      const screen = patterns.find((p) => p.id === screenId);
      if (screen && selectedPlans.has(id)) pages.push({ kind: 'cabling', screen, mode });
    }
  }

  const selectedMaps = new Set(options.selectedOutputMapIds);
  for (const map of outputMaps) {
    if (selectedMaps.has(map.id) && map.outputs.length > 0) pages.push({ kind: 'outputs', map });
  }

  const selectedSurfaces = new Set(options.selectedSurfaceIds);
  for (const surface of surfaces) if (selectedSurfaces.has(surface.id)) pages.push({ kind: 'surface', surface });

  const selectedPages = new Set(options.selectedPageIds);
  for (const page of customPages) {
    if (selectedPages.has(page.id) && page.pictures.length > 0) pages.push({ kind: 'custom', page });
  }
  return pages;
}

/** The content with the cover in front of it and the delivery specification behind; nothing without content. */
export function planPdfPages(
  options: ContentOptions & Pick<PdfExportOptions, 'includeCover' | 'includeDeliverySpec'>,
  patterns: readonly PatternConfig[],
  canvases: readonly CanvasProject[],
  surfaces: readonly SurfaceConfig[],
  customPages: readonly CustomPage[] = [],
  outputMaps: readonly OutputMap[] = [],
  cabling?: CablingSetup,
): PdfPagePlan[] {
  const pages = planContentPages(options, patterns, canvases, surfaces, customPages, outputMaps, cabling);
  if (pages.length === 0) return pages;
  if (options.includeCover) pages.unshift({ kind: 'cover' });
  if (options.includeDeliverySpec) pages.push({ kind: 'spec' });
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
  customPages: readonly CustomPage[] = [],
  outputMaps: readonly OutputMap[] = [],
  cabling?: CablingSetup,
): string[] {
  const errors: string[] = getMissingMetadata(options.metadata).map((key) => REQUIRED_METADATA[key]);

  const content = planContentPages(options, patterns, canvases, surfaces, customPages, outputMaps, cabling);
  if (content.length === 0) errors.push(`${CONTENT_REQUEST}.`);
  const printsPictures =
    content.some((page) => page.kind === 'custom') || (options.includeCover && options.coverPictures.length > 0);
  if (options.picturesLoading && printsPictures) {
    errors.push('The pictures are still loading.');
  } else if (options.includeCover && options.coverKind === 'full' && !options.coverPictures.some((p) => p.dataUrl)) {
    // A picture that is missing after a reload is not printed
    errors.push('Add a picture for the full page cover.');
  }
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
  /** In meters. */
  size: string;
  sizeMm: string;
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
    name: p.screenName.trim() || 'Untitled',
    size: `${+meters.width.toFixed(3)} x ${+meters.height.toFixed(3)} m`,
    sizeMm: `${mm(p.cols * p.physicalWidthMm)} x ${mm(p.rows * p.physicalHeightMm)} mm`,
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
    name: s.name.trim() || 'Untitled',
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

/** Key of the company logo in the image map. */
export const LOGO_IMAGE_ID = 'logo';

/** Key in the image map: a project file may give a surface the id of a screen or canvas. */
export function getImageId(kind: 'screen' | 'canvas' | 'surface' | 'picture' | 'cabling', id: string): string {
  return `${kind}:${id}`;
}

/** Fields that go into the PDF: enabled and not empty. */
export function getEnabledSpecFields(spec: DeliverySpec): DeliverySpecField[] {
  return spec.fields.filter((f) => f.enabled && (f.value.trim() !== '' || (f.url ?? '').trim() !== ''));
}
