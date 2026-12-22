import type { Content, ContentTable, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { getBounds, getItemRects, getOffsetLabel } from '../lib/canvasCalc';
import { preloadPatternLogos } from '../lib/logoImage';
import { renderCanvasImage, renderPatternImage, type RenderedImage } from '../lib/renderImages';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { DeliverySpec, PdfExportOptions } from '../types/pdf';
import { DELIVERY_SPEC_TITLE } from './deliverySpec';
import {
  getEnabledSpecFields,
  getPageScale,
  getPageSize,
  getPrintImageSide,
  getScreenGrid,
  getScreenSpec,
  mmToPt,
  normalizeScreensPerPage,
  planPdfPages,
  type PdfPagePlan,
} from './pdfLayout';

export interface PdfGenerationInput {
  options: PdfExportOptions;
  patterns: readonly PatternConfig[];
  canvases: readonly CanvasProject[];
  /** Called after every rendered page (done, total) so the UI can show progress. */
  onProgress?: (done: number, total: number) => void;
}

const TEXT_COLOR = '#111827';
const MUTED_COLOR = '#6b7280';
const LINE_COLOR = '#9ca3af';
const LINK_COLOR = '#1d4ed8';
const HEADER_FILL = '#e5e7eb';

type Images = Map<string, RenderedImage>;

interface Geometry {
  s: number;
  pageWidth: number;
  pageHeight: number;
  /** Side margin; with a custom frame it is the frame margin. */
  margin: number;
  top: number;
  bottom: number;
  footerHeight: number;
  availW: number;
  availH: number;
}

function getGeometry(options: PdfExportOptions): Geometry {
  const s = getPageScale(options.paperSize);
  const { width: pageWidth, height: pageHeight } = getPageSize(options.paperSize);
  const hasFrame = Boolean(options.customFrameDataUrl);
  const margin = hasFrame ? mmToPt(options.frameMarginMm) : 30 * s;
  const footerHeight = 66 * s;
  const top = margin + 34 * s;
  const bottom = (hasFrame ? margin : 22 * s) + footerHeight;
  return {
    s,
    pageWidth,
    pageHeight,
    margin,
    top,
    bottom,
    footerHeight,
    availW: pageWidth - 2 * margin,
    availH: pageHeight - top - bottom,
  };
}

const tableLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => LINE_COLOR,
  vLineColor: () => LINE_COLOR,
  paddingLeft: () => 4,
  paddingRight: () => 4,
  paddingTop: () => 2.5,
  paddingBottom: () => 2.5,
};

function headerCell(text: string, g: Geometry): TableCell {
  return { text, bold: true, fontSize: 7.5 * g.s, fillColor: HEADER_FILL, color: TEXT_COLOR };
}

function valueCell(text: string, g: Geometry): TableCell {
  return { text, fontSize: 8 * g.s, color: TEXT_COLOR };
}

function image(img: RenderedImage, maxW: number, maxH: number): Content {
  return { image: img.dataUrl, fit: [Math.max(10, maxW), Math.max(10, maxH)], alignment: 'center' };
}

function pageTitle(text: string, g: Geometry, pageBreak: boolean): Content {
  return {
    text,
    fontSize: 14 * g.s,
    bold: true,
    color: TEXT_COLOR,
    margin: [0, 0, 0, 6 * g.s],
    ...(pageBreak ? { pageBreak: 'before' as const } : {}),
  };
}

function singlePage(p: PatternConfig, images: Images, g: Geometry, pageBreak: boolean): Content[] {
  const spec = getScreenSpec(p);
  const img = images.get(p.id);
  const titleH = 24 * g.s;
  const tableH = 40 * g.s;
  const table: ContentTable = {
    margin: [0, 8 * g.s, 0, 0],
    layout: tableLayout,
    table: {
      widths: ['*', '*', '*', '*', '*', '*'],
      body: [
        ['Name', 'Size (mm / m)', 'Panel Size', 'Panel Resolution', 'Panel Configuration', 'Screen Resolution'].map((h) =>
          headerCell(h, g),
        ),
        [spec.name, spec.size, spec.panelSize, spec.panelResolution, spec.configuration, spec.resolution].map((v) =>
          valueCell(v, g),
        ),
      ],
    },
  };
  return [
    pageTitle(spec.name, g, pageBreak),
    ...(img ? [image(img, g.availW, g.availH - titleH - tableH - 16 * g.s)] : []),
    { table: table.table, layout: table.layout, margin: table.margin } as ContentTable,
  ];
}

function paramLines(p: PatternConfig, g: Geometry, fontSize: number, margin?: [number, number, number, number]): Content {
  const spec = getScreenSpec(p);
  const line = (label: string, value: string): Content => ({
    text: [{ text: `${label}: `, color: MUTED_COLOR }, { text: value, color: TEXT_COLOR }],
    fontSize,
    margin: [0, 0, 0, 2 * g.s],
  });
  return {
    margin,
    stack: [
      { text: spec.name, bold: true, fontSize: fontSize * 1.3, margin: [0, 0, 0, 3 * g.s], color: TEXT_COLOR },
      line('Size', spec.size),
      line('Panel Size', spec.panelSize),
      line('Panel Resolution', spec.panelResolution),
      line('Panel Configuration', spec.configuration),
      line('Screen Resolution', spec.resolution),
    ],
  };
}

function multiPage(screens: PatternConfig[], count: number, images: Images, g: Geometry, pageBreak: boolean): Content[] {
  const grid = getScreenGrid(count);
  const gap = 12 * g.s;
  const cellH = (g.availH - gap * (grid.rows - 1)) / grid.rows;
  const cellW = (g.availW - gap * (grid.cols - 1)) / grid.cols;
  const paramsW = 190 * g.s;

  const cell = (p: PatternConfig | undefined): Content => {
    if (!p) return { text: '' };
    const img = images.get(p.id);
    if (grid.params === 'side') {
      return {
        columns: [
          { width: '*', stack: img ? [image(img, cellW - paramsW - gap, cellH - 6 * g.s)] : [] },
          { width: paramsW, stack: [paramLines(p, g, 8 * g.s, [gap, 4 * g.s, 0, 0])] },
        ],
        columnGap: 0,
      };
    }
    // Name line, five parameter lines and spacing; the second grid row must not spill onto a new page
    const paramsH = 82 * g.s;
    return {
      stack: [
        ...(img ? [image(img, cellW, cellH - paramsH - 6 * g.s)] : []),
        paramLines(p, g, 6.5 * g.s, [0, 4 * g.s, 0, 0]),
      ],
    };
  };

  const rows: Content[] = [];
  for (let r = 0; r < grid.rows; r++) {
    const cells: Content[] = [];
    for (let c = 0; c < grid.cols; c++) cells.push(cell(screens[r * grid.cols + c]));
    // Rows without any screen (the last page) are not drawn
    if (!screens[r * grid.cols]) break;
    rows.push({ columns: cells, columnGap: gap, margin: [0, 0, 0, r < grid.rows - 1 ? gap : 0] });
  }
  return pageBreak ? [{ text: '', pageBreak: 'before' as const, fontSize: 1 }, ...rows] : rows;
}

function canvasPage(
  canvas: CanvasProject,
  patterns: readonly PatternConfig[],
  images: Images,
  g: Geometry,
  pageBreak: boolean,
): Content[] {
  const itemRects = getItemRects(canvas.items, patterns);
  const bounds = getBounds(itemRects.map((r) => r.rect));
  const img = images.get(canvas.id);
  const rowH = 15 * g.s;
  const tableH = (itemRects.length + 1) * rowH + 8 * g.s;
  const totalH = 20 * g.s;
  const titleH = 24 * g.s;

  const body: TableCell[][] = [
    ['Name', 'Position (TL)', 'Size (mm / m)', 'Panel Size', 'Panel Resolution', 'Panel Configuration', 'Screen Resolution'].map(
      (h) => headerCell(h, g),
    ),
  ];
  for (const { item, rect } of itemRects) {
    const p = patterns.find((x) => x.id === item.patternId);
    if (!p || !bounds) continue;
    const spec = getScreenSpec(p);
    body.push(
      [spec.name, getOffsetLabel(rect, bounds), spec.size, spec.panelSize, spec.panelResolution, spec.configuration, spec.resolution].map(
        (v) => valueCell(v, g),
      ),
    );
  }

  const total = img ? `Total Resolution: ${img.width} x ${img.height} px` : '';
  return [
    pageTitle(canvas.name || 'Canvas', g, pageBreak),
    ...(img ? [image(img, g.availW, g.availH - titleH - totalH - tableH - 16 * g.s)] : []),
    { text: total, bold: true, fontSize: 9 * g.s, margin: [0, 6 * g.s, 0, 4 * g.s], color: TEXT_COLOR },
    { table: { widths: ['*', 'auto', '*', '*', '*', '*', '*'], body }, layout: tableLayout },
  ];
}

function specPage(spec: DeliverySpec, g: Geometry): Content[] {
  const content: Content[] = [
    { text: DELIVERY_SPEC_TITLE, fontSize: 16 * g.s, bold: true, pageBreak: 'before', margin: [0, 0, 0, 10 * g.s] },
  ];

  const fields = getEnabledSpecFields(spec);
  if (fields.length > 0) {
    const body: TableCell[][] = fields.map((f) => {
      const value: Content[] = [];
      if (f.value.trim()) value.push({ text: f.value, fontSize: 9.5 * g.s });
      if (f.url?.trim()) {
        value.push({
          text: f.url.trim(),
          link: f.url.trim(),
          color: LINK_COLOR,
          decoration: 'underline',
          fontSize: 8.5 * g.s,
        });
      }
      return [{ text: f.label, bold: true, fontSize: 9.5 * g.s, fillColor: HEADER_FILL }, { stack: value }];
    });
    content.push({ table: { widths: [150 * g.s, '*'], body }, layout: tableLayout });
  }

  if (spec.namingEnabled && (spec.namingStructure.trim() || spec.namingExample.trim())) {
    content.push({ text: 'Naming Structure', bold: true, fontSize: 11 * g.s, margin: [0, 14 * g.s, 0, 3 * g.s] });
    if (spec.namingStructure.trim()) content.push({ text: spec.namingStructure, fontSize: 9.5 * g.s });
    if (spec.namingExample.trim()) {
      content.push({
        text: [{ text: 'Example: ', color: MUTED_COLOR }, { text: spec.namingExample }],
        fontSize: 9.5 * g.s,
        margin: [0, 3 * g.s, 0, 0],
      });
    }
  }

  if (spec.commentsEnabled && spec.comments.trim()) {
    content.push({ text: 'Comments', bold: true, fontSize: 11 * g.s, margin: [0, 14 * g.s, 0, 3 * g.s] });
    content.push({ text: spec.comments, fontSize: 9.5 * g.s, lineHeight: 1.25 });
  }
  return content;
}

/** Engineering title block drawn at the bottom of every page. */
function buildFooter(options: PdfExportOptions, g: Geometry) {
  const meta = options.metadata;
  const year = new Date().getFullYear();
  const owner = meta.companyName?.trim() || meta.projectName.trim();
  const notice =
    `Copyright ${year} ${owner}. All rights reserved. This document contains proprietary information and must not be ` +
    'copied, reproduced or disclosed to third parties without written permission.';
  const logoW = 78 * g.s;

  const labeled = (label: string, value: string): Content => ({
    stack: [
      { text: label, fontSize: 6 * g.s, color: MUTED_COLOR },
      { text: value || '-', fontSize: 9 * g.s, bold: true, color: TEXT_COLOR },
    ],
  });

  return (currentPage: number, pageCount: number): Content => ({
    margin: [g.margin, 0, g.margin, 0],
    layout: tableLayout,
    table: {
      widths: [logoW, '*', '*', 62 * g.s, 92 * g.s, 56 * g.s],
      body: [
        [
          meta.companyLogoUrl
            ? { image: meta.companyLogoUrl, fit: [logoW - 8, 30 * g.s], alignment: 'center' }
            : { text: meta.companyName ?? '', fontSize: 8 * g.s, bold: true, color: TEXT_COLOR },
          labeled('Project Name', meta.projectName),
          labeled('Description', meta.venue ?? ''),
          labeled('Date', meta.date),
          labeled('Drawn By', `${meta.drawnBy}${meta.version ? `  (v${meta.version})` : ''}`),
          labeled('Page', `${currentPage} of ${pageCount}`),
        ],
        [{ text: notice, colSpan: 6, fontSize: 5.5 * g.s, color: MUTED_COLOR }, {}, {}, {}, {}, {}],
      ],
    },
  });
}

/** Builds the pdfmake document definition from the already rendered images. */
export function buildDocumentDefinition(
  options: PdfExportOptions,
  plan: readonly PdfPagePlan[],
  patterns: readonly PatternConfig[],
  images: Images,
): TDocumentDefinitions {
  const g = getGeometry(options);
  const count = normalizeScreensPerPage(options.screensPerPage);

  const content: Content[] = [];
  plan.forEach((page, index) => {
    const pageBreak = index > 0;
    if (page.kind === 'screens') {
      content.push(
        ...(options.layoutMode === 'single_per_page' && page.screens[0]
          ? singlePage(page.screens[0], images, g, pageBreak)
          : multiPage(page.screens, count, images, g, pageBreak)),
      );
    } else if (page.kind === 'canvas') {
      content.push(...canvasPage(page.canvas, patterns, images, g, pageBreak));
    } else if (options.deliverySpec) {
      content.push(...specPage(options.deliverySpec, g));
    }
  });

  const meta = options.metadata;
  const frame = options.customFrameDataUrl;
  return {
    pageSize: { width: g.pageWidth, height: g.pageHeight },
    pageMargins: [g.margin, g.top, g.margin, g.bottom],
    info: { title: meta.projectName, author: meta.drawnBy, subject: meta.venue || 'Pixel map' },
    defaultStyle: { font: 'Roboto', color: TEXT_COLOR },
    header: () => ({
      columns: [
        { text: meta.projectName, fontSize: 19 * g.s, bold: true, color: TEXT_COLOR },
        { text: meta.venue ?? '', fontSize: 10 * g.s, color: MUTED_COLOR, alignment: 'right', margin: [0, 8 * g.s, 0, 0] },
      ],
      margin: [g.margin, g.margin * 0.55, g.margin, 0],
    }),
    background: () =>
      frame
        ? { image: frame, width: g.pageWidth, height: g.pageHeight, absolutePosition: { x: 0, y: 0 } }
        : {
            canvas: [
              {
                type: 'rect',
                x: 14 * g.s,
                y: 14 * g.s,
                w: g.pageWidth - 28 * g.s,
                h: g.pageHeight - 28 * g.s,
                lineWidth: 1,
                lineColor: '#374151',
              },
            ],
          },
    footer: buildFooter(options, g),
    content,
  };
}

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Loads pdfmake and its fonts on first use, so they never enter the initial bundle. */
async function loadPdfMake() {
  const [pdfModule, fontsModule] = await Promise.all([import('pdfmake/build/pdfmake'), import('pdfmake/build/vfs_fonts')]);
  const pdfMake = (pdfModule as unknown as { default?: typeof pdfModule }).default ?? pdfModule;
  const vfs = (fontsModule as unknown as { default?: typeof fontsModule }).default ?? fontsModule;
  pdfMake.addVirtualFileSystem(vfs as never);
  return pdfMake;
}

/** Renders the selected content and produces the PDF file. Rendering is sequential so the UI stays responsive. */
export async function generatePdf(input: PdfGenerationInput): Promise<Blob> {
  const { options, patterns, canvases, onProgress } = input;
  const plan = planPdfPages(options, patterns, canvases);
  if (plan.length === 0) throw new Error('Nothing is selected for the export');

  const maxSide = getPrintImageSide(options.paperSize);
  const jobs = plan.filter((p) => p.kind !== 'spec');
  const total = jobs.reduce((n, p) => n + (p.kind === 'screens' ? p.screens.length : 1), 0) + 1;
  let done = 0;
  const step = async () => {
    onProgress?.(++done, total);
    await yieldToUi();
  };

  // Custom logos are decoded asynchronously; drawing needs them ready
  await preloadPatternLogos(patterns);

  const images: Images = new Map();
  for (const page of plan) {
    if (page.kind === 'screens') {
      for (const p of page.screens) {
        images.set(p.id, renderPatternImage(p, maxSide));
        await step();
      }
    } else if (page.kind === 'canvas') {
      images.set(page.canvas.id, renderCanvasImage(page.canvas, patterns, maxSide));
      await step();
    }
  }

  const pdfMake = await loadPdfMake();
  const blob = await pdfMake.createPdf(buildDocumentDefinition(options, plan, patterns, images)).getBlob();
  await step();
  return blob;
}
