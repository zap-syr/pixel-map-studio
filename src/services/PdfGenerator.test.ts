import { describe, expect, it } from 'vitest';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import type { PdfExportOptions } from '../types/pdf';
import { createDefaultDeliverySpec } from './deliverySpec';
import { buildDocumentDefinition } from './PdfGenerator';
import { createDefaultPdfMetadata, planPdfPages, surfaceImageId } from './pdfLayout';

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function setup(patch: Partial<PdfExportOptions> = {}) {
  const patterns = [createDefaultPattern({ id: 'a', screenName: 'A' }), createDefaultPattern({ id: 'b', screenName: 'B' })];
  const options: PdfExportOptions = {
    layoutMode: 'single_per_page',
    selectedScreenIds: ['a', 'b'],
    selectedCanvasIds: [],
    selectedSurfaceIds: [],
    includeDeliverySpec: true,
    paperSize: 'A4',
    frameMarginMm: 15,
    deliverySpec: createDefaultDeliverySpec(),
    metadata: { ...createDefaultPdfMetadata('Lexus'), drawnBy: 'Me' },
    ...patch,
  };
  const images = new Map(patterns.map((p) => [p.id, { dataUrl: pixel, width: 3840, height: 1920 }]));
  const plan = planPdfPages(options, patterns, [], []);
  return { options, patterns, images, plan };
}

describe('buildDocumentDefinition', () => {
  it('creates a landscape A4 document with one content block per page', () => {
    const { options, patterns, images, plan } = setup();
    const doc = buildDocumentDefinition(options, plan, patterns, images);
    expect(doc.pageSize).toEqual({ width: 841.89, height: 595.28 });
    expect(Array.isArray(doc.content)).toBe(true);
    // Two screen pages and the delivery specification: later pages start with a page break
    const breaks = (doc.content as unknown as Array<Record<string, unknown>>).filter((c) => c.pageBreak === 'before');
    expect(breaks).toHaveLength(2);
  });

  it('uses the A3 size and scales the margins', () => {
    const { options, patterns, images, plan } = setup({ paperSize: 'A3' });
    const doc = buildDocumentDefinition(options, plan, patterns, images);
    expect(doc.pageSize).toEqual({ width: 1190.55, height: 841.89 });
    const margins = doc.pageMargins as number[];
    expect(margins[0]).toBeGreaterThan(30);
  });

  it('draws the custom frame as the page background instead of the built-in border', () => {
    const { options, patterns, images, plan } = setup({ customFrameDataUrl: pixel });
    const doc = buildDocumentDefinition(options, plan, patterns, images);
    const background = (doc.background as unknown as () => Record<string, unknown>)();
    expect(background.image).toBe(pixel);
  });

  it('gives a split surface a page with its picture and a projector table that may break', () => {
    const { options, patterns, images } = setup({ selectedScreenIds: [], includeDeliverySpec: false });
    const surface = createDefaultSurface({ id: 's', mode: 'projectors' });
    const plan = planPdfPages({ ...options, selectedSurfaceIds: ['s'] }, patterns, [], [surface]);
    images.set(surfaceImageId('s'), { dataUrl: pixel, width: 4992, height: 1200 });
    const content = buildDocumentDefinition(options, plan, patterns, images).content as unknown as Array<
      Record<string, unknown>
    >;
    expect(content.some((c) => c.image === pixel)).toBe(true);
    const table = content.at(-1)?.table as { headerRows: number; dontBreakRows: boolean; body: unknown[] };
    expect(table).toMatchObject({ headerRows: 2, keepWithHeaderRows: 2, dontBreakRows: true });
    expect(table.body).toHaveLength(5);
    expect(table.body[0]).toMatchObject([{ text: 'SURFACE 1 - projectors', colSpan: 6 }, {}, {}, {}, {}, {}]);
  });

  it('keeps a single projector in one piece and cuts a long name in the caption', () => {
    const { options, patterns, images } = setup({ selectedScreenIds: [], includeDeliverySpec: false });
    const surface = createDefaultSurface({ id: 's', mode: 'projectors', across: 1, name: 'WIDE '.repeat(80) });
    const plan = planPdfPages({ ...options, selectedSurfaceIds: ['s'] }, patterns, [], [surface]);
    const content = buildDocumentDefinition(options, plan, patterns, images).content as unknown as Array<
      Record<string, unknown>
    >;
    const table = content.at(-1)?.table as { keepWithHeaderRows: number; body: Array<Array<{ text?: string }>> };
    expect(table.keepWithHeaderRows).toBe(1);
    expect(table.body[0]?.[0]?.text).toMatch(/^WIDE .*\.\.\. - projectors$/);
  });

  it('puts page numbers into the footer', () => {
    const { options, patterns, images, plan } = setup();
    const doc = buildDocumentDefinition(options, plan, patterns, images);
    const footer = (doc.footer as (page: number, count: number) => unknown)(2, 5);
    expect(JSON.stringify(footer)).toContain('2 of 5');
  });
});
