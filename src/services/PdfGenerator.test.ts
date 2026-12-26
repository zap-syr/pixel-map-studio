import { describe, expect, it } from 'vitest';
import { routed } from '../lib/cabling/testScreens';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import type { PdfExportOptions } from '../types/pdf';
import { createDefaultDeliverySpec } from './deliverySpec';
import { buildDocumentDefinition, buildSheets, type PdfFont } from './PdfGenerator';
import { createDefaultPdfMetadata, getImageId, LOGO_IMAGE_ID, planPdfPages } from './pdfLayout';
import type { Sheet } from './pdfPages/sheet';

const pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const font: PdfFont = { measure: (text, size) => text.length * size * 0.55, ascent: () => 0.9 };

const textsOf = (sheet: Sheet | undefined) =>
  (sheet?.items ?? []).flatMap((i) => (i.kind === 'text' ? [i.text] : []));

function setup(patch: Partial<PdfExportOptions> = {}) {
  const patterns = [createDefaultPattern({ id: 'a', screenName: 'A' }), createDefaultPattern({ id: 'b', screenName: 'B' })];
  const surfaces = [createDefaultSurface({ id: 's', name: 'Wall', mode: 'projectors' })];
  const canvases = [{ id: 'c', name: 'Main', items: [{ id: 'i', patternId: 'a', x: 0, y: 0 }] }];
  const options: PdfExportOptions = {
    layoutMode: 'single_per_page',
    selectedScreenIds: ['a', 'b'],
    selectedCanvasIds: [],
    selectedCablingIds: [],
    selectedOutputMapIds: [],
    selectedSurfaceIds: [],
    selectedPageIds: [],
    includeCover: false,
    coverKind: 'title',
    coverPictures: [],
    includeDeliverySpec: true,
    paperSize: 'A4',
    deliverySpec: createDefaultDeliverySpec(),
    linkText: 'Pixel Grids',
    linkUrl: '',
    metadata: { ...createDefaultPdfMetadata('Launch'), drawnBy: 'Me', date: '2026-08-14' },
    units: 'metric',
    ...patch,
  };
  const image = { dataUrl: pixel, width: 3840, height: 1920 };
  const images = new Map([
    ...patterns.map((p) => [getImageId('screen', p.id), image] as const),
    [getImageId('surface', 's'), image],
    [getImageId('canvas', 'c'), image],
  ]);
  const plan = planPdfPages(options, patterns, canvases, surfaces);
  return { options, patterns, images, plan };
}

const sheetsOf = (patch: Partial<PdfExportOptions> = {}) => {
  const { options, patterns, images, plan } = setup(patch);
  return buildSheets(options, plan, patterns, images, font.measure);
};

describe('buildSheets', () => {
  it('titles every page and numbers it, the cover included', () => {
    const sheets = sheetsOf({ includeCover: true, selectedCanvasIds: ['c'], selectedSurfaceIds: ['s'] });
    expect(sheets.map((s) => s.title)).toEqual([
      'Cover',
      'Screen Details',
      'Screen Details',
      'Canvas Layout',
      'Projection Surface',
      'File Delivery Specification',
    ]);
    sheets.forEach((sheet, i) => {
      expect(textsOf(sheet)).toEqual(expect.arrayContaining([sheet.title, String(i + 1), 'of 6', '14 Aug 2026']));
    });
  });

  it('prints neither border nor title block on a full page cover, which still counts', () => {
    const picture = { id: 'p', dataUrl: pixel, width: 100, height: 50 };
    const [cover, next] = sheetsOf({ includeCover: true, coverKind: 'full', coverPictures: [picture] });
    expect(cover?.items).toEqual([expect.objectContaining({ kind: 'image', key: 'cover:p', cover: true })]);
    expect(textsOf(next)).toContain('2');
  });

  it('puts the logo of the title block on every page', () => {
    const { options, patterns, images, plan } = setup();
    images.set(LOGO_IMAGE_ID, { dataUrl: pixel, width: 300, height: 100 });
    for (const sheet of buildSheets(options, plan, patterns, images, font.measure)) {
      expect(sheet.items).toContainEqual(expect.objectContaining({ kind: 'image', key: LOGO_IMAGE_ID }));
    }
  });
});

type Node = Record<string, unknown> & { absolutePosition?: { x: number; y: number } };

describe('buildDocumentDefinition', () => {
  const definition = (patch: Partial<PdfExportOptions> = {}) => {
    const { options, patterns, images, plan } = setup(patch);
    return buildDocumentDefinition(options, plan, patterns, images, font);
  };

  it('is the same with a cabled project while no cabling plan is selected', () => {
    const { options, patterns, images, plan } = setup();
    const cabled = routed(patterns);
    const written = buildDocumentDefinition(options, plan, patterns, images, font, undefined, cabled);
    expect(JSON.stringify(written)).toBe(JSON.stringify(definition()));
    expect(planPdfPages(options, patterns, [], [], [], [], cabled)).toEqual(planPdfPages(options, patterns, [], []));
  });

  it('creates a landscape A4 document that breaks before every following page', () => {
    const doc = definition();
    expect(doc.pageSize).toEqual({ width: 841.89, height: 595.28 });
    const content = doc.content as unknown as Node[];
    // Two screen pages and the delivery specification
    expect(content.filter((c) => c.pageBreak === 'before')).toHaveLength(2);
    expect(content.every((c) => c.pageBreak === 'before' || c.absolutePosition)).toBe(true);
  });

  it('scales every position and size for A3', () => {
    const textOf = (paper: 'A4' | 'A3') =>
      (definition({ paperSize: paper }).content as unknown as Node[]).find((c) => c.text === 'A');
    const a4 = textOf('A4');
    const a3 = textOf('A3');
    const s = 1190.55 / 841.89;
    expect(a3?.fontSize).toBeCloseTo((a4?.fontSize as number) * s);
    expect(a3?.absolutePosition?.x).toBeCloseTo(a4!.absolutePosition!.x * s);
    expect(a3?.absolutePosition?.y).toBeCloseTo(a4!.absolutePosition!.y * s);
  });

  it('writes the logo of the app as a vector, scaled with the paper', () => {
    const markOf = (paper: 'A4' | 'A3') =>
      (definition({ paperSize: paper }).content as unknown as Node[]).find((c) => typeof c.svg === 'string')!;
    const s = 1190.55 / 841.89;
    expect(markOf('A4').svg).toContain('<path');
    expect(markOf('A3').height).toBeCloseTo((markOf('A4').height as number) * s);
    expect(markOf('A3').absolutePosition?.x).toBeCloseTo(markOf('A4').absolutePosition!.x * s);
  });

  it('keeps every picture once and links the test pictures', () => {
    const doc = definition({ linkUrl: 'https://files.example.com/x' });
    expect(doc.images).toHaveProperty([getImageId('screen', 'a')]);
    expect(doc.content).toContainEqual(
      expect.objectContaining({ text: 'Pixel Grids', link: 'https://files.example.com/x' }),
    );
  });
});
