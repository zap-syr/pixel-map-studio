import type { Content, ContentTable, TDocumentDefinitions, TableCell } from 'pdfmake/interfaces';
import { getBounds, getItemRects, getOffsetLabel } from '../lib/canvasCalc';
import { ellipsize } from '../lib/projectorText';
import type { RenderedImage } from '../lib/renderImages';
import type { CanvasProject } from '../types/canvas';
import type { PatternConfig } from '../types/pattern';
import type { DeliverySpec, PdfExportOptions } from '../types/pdf';
import { DELIVERY_SPEC_TITLE } from './deliverySpec';
import {
  getEnabledSpecFields,
  getPageScale,
  getPageSize,
  getScreenGrid,
  getScreenSpec,
  getSurfaceSpec,
  mmToPt,
  normalizeScreensPerPage,
  surfaceImageId,
  type PdfPagePlan,
  type SurfaceSpec,
} from './pdfLayout';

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

/** The picture of a surface shrinks down to this share of the content height to keep its tables on one page. */
const SURFACE_PICTURE_MIN = 0.3;
/** The share it gets when the tables continue on the next page anyway. */
const SURFACE_PICTURE_SPLIT = 0.45;

/** Width of a text from rough Roboto glyph widths, on the wide side: the worker cannot measure it. */
function approxWidth(text: string, fontSize: number): number {
  let em = 0;
  for (const char of text) {
    if (/[MW@%\u2E80-\uFFFF]/.test(char)) em += 0.92;
    else if (/\p{Lu}/u.test(char)) em += 0.68;
    else em += 0.56;
  }
  return em * fontSize;
}

/** Lines a text takes in a column: only to reserve room under the picture. */
function lineCount(text: string, width: number, fontSize: number): number {
  return Math.max(1, Math.ceil(approxWidth(text, fontSize) / Math.max(1, width)));
}

/**
 * pdfmake widens a table past the page for a word longer than its column, so such a name breaks anywhere.
 * Only then: the setting would also cut ordinary words in two.
 */
function breakLongWords(text: string, width: number, fontSize: number): { wordBreak?: 'break-all' } {
  const longest = Math.max(...text.split(/\s+/).map((word) => word.length));
  return longest * fontSize * 0.7 > width ? { wordBreak: 'break-all' } : {};
}

/** Width of the text in a cell over `span` of `count` equal columns of a table over the whole page. */
function columnWidth(count: number, g: Geometry, span = 1): number {
  return (g.availW * span) / count - 8.5;
}

/** The projector table lies on the columns of the table above it: name 2, resolution 1, position 1, blend 2. */
const PROJECTOR_SPANS = [2, 1, 1, 2] as const;
const SPLIT_COLUMNS = 6;

/** A row of the projector table, with the empty cells that pdfmake wants behind a spanning one. */
function spanRow(cells: readonly TableCell[]): TableCell[] {
  return cells.flatMap((cell, i) => {
    const colSpan = PROJECTOR_SPANS[i] ?? 1;
    return [{ ...(cell as object), colSpan } as TableCell, ...Array.from({ length: colSpan - 1 }, () => ({}))];
  });
}

/** `<surface> - projectors` on one line, so that a continued page tells whose table it is. */
function projectorsCaption(name: string, g: Geometry): string {
  const suffix = ' - projectors';
  const fontSize = 7.5 * g.s;
  const room = g.availW - 8.5 - approxWidth(suffix, fontSize);
  return `${ellipsize(name.replace(/\s+/g, ' '), room, (text) => approxWidth(text, fontSize))}${suffix}`;
}

/**
 * Heights of what is under and above the picture on a surface page: up to the end of the first table, up to
 * the first two rows of the projector table, and the whole.
 */
function surfaceTextHeight(
  spec: SurfaceSpec,
  columns: number,
  g: Geometry,
): { summary: number; start: number; all: number } {
  const lineH = 1.18;
  const rowH = (lines: number) => lines * 8 * g.s * lineH + 5.5;
  const title = lineCount(spec.name, g.availW, 14 * g.s) * 14 * g.s * lineH + 6 * g.s;
  const summary = 8 * g.s + rowH(1) + rowH(lineCount(spec.name, columnWidth(columns, g), 8 * g.s));
  const top = title + summary;
  if (!spec.projectors) return { summary: top, start: top, all: top };
  const facts = 8 * g.s * lineH + 12 * g.s;
  const nameW = columnWidth(SPLIT_COLUMNS, g, PROJECTOR_SPANS[0]);
  const rows = spec.projectors.rows.map((row) => rowH(lineCount(row.name, nameW, 8 * g.s)));
  // With the caption and the column titles
  const head = top + facts + 2 * rowH(1);
  const sum = (heights: readonly number[]) => heights.reduce((total, h) => total + h, head);
  return { summary: top, start: sum(rows.slice(0, 2)), all: sum(rows) };
}

function surfacePage(surface: SurfaceSpec, img: RenderedImage | undefined, g: Geometry, pageBreak: boolean): Content[] {
  const split = surface.projectors;
  const columns: Array<[string, string]> = [
    ['Name', surface.name],
    ['Size', surface.size],
    ['Resolution', surface.resolution],
    ['Pixel Size', surface.pixelSize],
  ];
  if (split) columns.push(['Projectors', split.grid], ['Overlap', split.overlap]);
  // Everything on one page if the picture keeps a sensible height; a wide one needs less than that anyway
  const heights = surfaceTextHeight(surface, columns.length, g);
  const rest = g.availH - heights.all - 16 * g.s;
  const natural = img ? (g.availW * img.height) / img.width : 0;
  const fits = rest >= Math.min(g.availH * SURFACE_PICTURE_MIN, natural);
  // The first table always stays under the picture, so a very long name takes room from the picture
  const pictureH = Math.min(fits ? rest : g.availH * SURFACE_PICTURE_SPLIT, g.availH - heights.summary - 16 * g.s);
  // A table that cannot start under the picture takes the facts above it along to the next page
  const tableMoves = !fits && heights.start + Math.min(pictureH, natural) > g.availH;

  const nameCell = (name: string, width: number) =>
    ({
      ...(valueCell(name, g) as object),
      ...breakLongWords(name, width, 8 * g.s),
    }) as TableCell;

  const content: Content[] = [
    {
      ...(pageTitle(surface.name, g, pageBreak) as object),
      ...breakLongWords(surface.name, g.availW, 14 * g.s),
    } as Content,
    ...(img ? [image(img, g.availW, pictureH)] : []),
    {
      margin: [0, 8 * g.s, 0, 0],
      layout: tableLayout,
      table: {
        headerRows: 1,
        keepWithHeaderRows: 1,
        dontBreakRows: true,
        widths: columns.map(() => '*'),
        body: [
          columns.map(([title]) => headerCell(title, g)),
          // The name comes first
          columns.map(([, value], i) =>
            i === 0 ? nameCell(value, columnWidth(columns.length, g)) : valueCell(value, g),
          ),
        ],
      },
    },
  ];
  if (!split) return content;

  const facts: Array<[string, string]> = [
    ['Image per projector', split.imageSize],
    ['Throw ratio', split.throwRatio],
    ['Distance to the wall', split.distance],
  ];
  content.push({
    text: facts.flatMap(([label, value], i) => [
      { text: `${i > 0 ? '      ' : ''}${label}: `, color: MUTED_COLOR },
      { text: value },
    ]),
    fontSize: 8 * g.s,
    preserveLeadingSpaces: true,
    margin: [0, 8 * g.s, 0, 4 * g.s],
    ...(tableMoves ? { pageBreak: 'before' as const } : {}),
  });
  content.push({
    layout: tableLayout,
    table: {
      headerRows: 2,
      // Never the header with a single row at the foot of a page. No more than there are: pdfmake drops the table
      keepWithHeaderRows: Math.min(2, split.rows.length),
      dontBreakRows: true,
      widths: Array.from({ length: SPLIT_COLUMNS }, () => '*'),
      body: [
        [
          { ...(headerCell(projectorsCaption(surface.name, g), g) as object), colSpan: SPLIT_COLUMNS } as TableCell,
          ...Array.from({ length: SPLIT_COLUMNS - 1 }, () => ({})),
        ],
        spanRow(['Name', 'Resolution', 'Position (px)', split.seamTitle].map((h) => headerCell(h, g))),
        ...split.rows.map((r) =>
          spanRow([
            nameCell(r.name, columnWidth(SPLIT_COLUMNS, g, PROJECTOR_SPANS[0])),
            ...[r.resolution, r.position, r.seam].map((v) => valueCell(v, g)),
          ]),
        ),
      ],
    },
  });
  return content;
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
    } else if (page.kind === 'surface') {
      const img = images.get(surfaceImageId(page.surface.id));
      content.push(...surfacePage(getSurfaceSpec(page.surface), img, g, pageBreak));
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
