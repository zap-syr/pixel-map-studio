/**
 * Puts the pages together and writes them as a pdfmake document definition. The pages are laid out by the
 * modules in `pdfPages/` (A4 points); here they only get their page numbers and are scaled to the paper.
 */
import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import { getBounds, getItemRects } from '../lib/canvasCalc';
import type { RenderedImage } from '../lib/renderImages';
import type { Units } from '../lib/units';
import type { CablingSetup } from '../types/cabling';
import type { PatternConfig } from '../types/pattern';
import type { PdfExportOptions } from '../types/pdf';
import {
  getImageId,
  getPageScale,
  getPageSize,
  getScreenSpec,
  getSurfaceSpec,
  LOGO_IMAGE_ID,
  normalizeScreensPerPage,
  type PdfPagePlan,
} from './pdfLayout';
import { cablingSheets, planCablingPage } from './pdfPages/cabling';
import { canvasSheets } from './pdfPages/canvas';
import { coverImageKey, coverSheet } from './pdfPages/cover';
import { customSheet } from './pdfPages/custom';
import { buildFrame, type FrameLogo } from './pdfPages/frame';
import { outputSheets } from './pdfPages/outputs';
import { screensSheet } from './pdfPages/screens';
import type { Measure, PageItem, Sheet } from './pdfPages/sheet';
import { specSheets } from './pdfPages/spec';
import { surfaceSheets } from './pdfPages/surface';

/** What the layout needs to know about the font. */
export interface PdfFont {
  measure: Measure;
  /** Height of the letters above the baseline, as a share of the font size. */
  ascent: (bold: boolean) => number;
}

type Images = ReadonlyMap<string, RenderedImage>;

function getCanvasRows(
  canvas: Extract<PdfPagePlan, { kind: 'canvas' }>['canvas'],
  patterns: readonly PatternConfig[],
  units: Units,
): string[][] {
  const itemRects = getItemRects(canvas.items, patterns);
  const bounds = getBounds(itemRects.map((r) => r.rect));
  return itemRects.flatMap(({ item, rect }) => {
    const p = patterns.find((x) => x.id === item.patternId);
    if (!p || !bounds) return [];
    const spec = getScreenSpec(p, units);
    const position = `${Math.round(rect.x - bounds.minX)}, ${Math.round(rect.y - bounds.minY)}`;
    return [
      [spec.name, position, spec.resolution, spec.size, spec.configuration, spec.panelSize, spec.panelResolution],
    ];
  });
}

/** Every page of the document, without the border and the title block. */
function contentSheets(
  options: PdfExportOptions,
  plan: readonly PdfPagePlan[],
  patterns: readonly PatternConfig[],
  images: Images,
  measure: Measure,
  cabling: CablingSetup | undefined,
): Sheet[] {
  const perPage =options.layoutMode === 'single_per_page' ? 1 : normalizeScreensPerPage(options.screensPerPage);
  const aspect = (key: string) => {
    const image = images.get(key);
    return image ? image.width / image.height : 1;
  };

  return plan.flatMap((page): Sheet[] => {
    switch (page.kind) {
      case 'cover':
        return [coverSheet(measure, options.coverKind, options.coverPictures, options.metadata)];
      case 'screens': {
        const screens = page.screens.map((p) => {
          const key = getImageId('screen', p.id);
          return { spec: getScreenSpec(p, options.units), key, aspect: aspect(key) };
        });
        return [screensSheet(measure, screens, perPage)];
      }
      case 'canvas': {
        const key = getImageId('canvas', page.canvas.id);
        const image = images.get(key);
        return canvasSheets(measure, {
          name: page.canvas.name,
          key,
          width: image?.width ?? 1,
          height: image?.height ?? 1,
          rows: getCanvasRows(page.canvas, patterns, options.units),
        });
      }
      case 'cabling':
        return cabling
          ? cablingSheets(measure, planCablingPage(patterns, cabling, page.screen, page.mode, options.units), images)
          : [];
      case 'outputs':
        return outputSheets(measure, page.map, patterns);
      case 'surface': {
        const key = getImageId('surface', page.surface.id);
        return surfaceSheets(measure, { spec: getSurfaceSpec(page.surface, options.units), key, aspect: aspect(key) });
      }
      case 'custom':
        return [customSheet(measure, page.page, (key) => images.has(key), options.units, options.picturesLoading)];
      case 'spec':
        return options.deliverySpec
          ? specSheets(measure, options.deliverySpec, options.linkText, options.linkUrl)
          : [];
    }
  });
}

/** The finished pages, numbered, with the border and the title block. */
export function buildSheets(
  options: PdfExportOptions,
  plan: readonly PdfPagePlan[],
  patterns: readonly PatternConfig[],
  images: Images,
  measure: Measure,
  cabling?: CablingSetup,
): Sheet[] {
  const sheets = contentSheets(options, plan, patterns, images, measure, cabling);
  const logoImage = images.get(LOGO_IMAGE_ID);
  const logo: FrameLogo | null = logoImage
    ? { key: LOGO_IMAGE_ID, aspect: logoImage.width / logoImage.height }
    : null;
  return sheets.map((sheet, i) =>
    sheet.framed
      ? {
          ...sheet,
          items: [
            ...sheet.items,
            ...buildFrame(measure, options.metadata, logo, sheet.title, i + 1, sheets.length),
          ],
        }
      : sheet,
  );
}

/** The vector shapes of a page go into one canvas below its pictures and texts. */
function pageContent(items: readonly PageItem[], s: number, font: PdfFont): Content[] {
  const vectors: unknown[] = [];
  const images: Content[] = [];
  const texts: Content[] = [];
  for (const item of items) {
    if (item.kind === 'rect') {
      const { x, y, w, h } = item.box;
      vectors.push({
        type: 'rect',
        x: x * s,
        y: y * s,
        w: w * s,
        h: h * s,
        ...(item.fill ? { color: item.fill } : {}),
        ...(item.stroke ? { lineColor: item.stroke, lineWidth: (item.lineWidth ?? 1) * s } : {}),
      });
    } else if (item.kind === 'line') {
      vectors.push({
        type: 'line',
        x1: item.x1 * s,
        y1: item.y1 * s,
        x2: item.x2 * s,
        y2: item.y2 * s,
        lineWidth: item.width * s,
        lineColor: item.color,
      });
    } else if (item.kind === 'text') {
      texts.push({
        text: item.text,
        fontSize: item.size * s,
        bold: item.bold,
        color: item.color,
        noWrap: true,
        ...(item.link ? { link: item.link } : {}),
        absolutePosition: { x: item.x * s, y: (item.y - font.ascent(item.bold) * item.size) * s },
      });
    } else if (item.kind === 'svg') {
      images.push({
        svg: item.svg,
        width: item.box.w * s,
        height: item.box.h * s,
        absolutePosition: { x: item.box.x * s, y: item.box.y * s },
      });
    } else {
      // A side of zero would make pdfmake fall back to the size of the file
      const width = Math.max(0.1, item.box.w * s);
      const height = Math.max(0.1, item.box.h * s);
      images.push({
        image: item.key,
        ...(item.cover ? { cover: { width, height } } : { width, height }),
        absolutePosition: { x: item.box.x * s, y: item.box.y * s },
      } as Content);
    }
  }
  const shapes = vectors.length > 0 ? [{ canvas: vectors, absolutePosition: { x: 0, y: 0 } } as Content] : [];
  return [...shapes, ...images, ...texts];
}

/** Builds the pdfmake document definition from the already rendered images. */
export function buildDocumentDefinition(
  options: PdfExportOptions,
  plan: readonly PdfPagePlan[],
  patterns: readonly PatternConfig[],
  images: Images,
  font: PdfFont,
  /** Gets the finished pages, for what has to be known about them besides the document. */
  onSheets?: (sheets: readonly Sheet[]) => void,
  cabling?: CablingSetup,
): TDocumentDefinitions {
  const s = getPageScale(options.paperSize);
  const sheets = buildSheets(options, plan, patterns, images, font.measure, cabling);
  onSheets?.(sheets);
  const content = sheets.flatMap((sheet, i) => [
    ...(i > 0 ? [{ text: '', pageBreak: 'before' as const }] : []),
    ...pageContent(sheet.items, s, font),
  ]);

  const dictionary: Record<string, string> = {};
  for (const [key, image] of images) dictionary[key] = image.dataUrl;
  for (const picture of options.coverPictures) dictionary[coverImageKey(picture.id)] = picture.dataUrl;

  const meta = options.metadata;
  return {
    pageSize: getPageSize(options.paperSize),
    pageMargins: 0,
    info: { title: meta.projectName, author: meta.drawnBy, subject: meta.venue || 'Pixel map' },
    defaultStyle: { font: 'Roboto' },
    images: dictionary,
    content,
  };
}
