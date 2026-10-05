import { describe, expect, it } from 'vitest';
import { createDefaultPattern } from '../lib/defaults';
import type { CanvasProject } from '../types/canvas';
import type { PdfExportOptions } from '../types/pdf';
import { createDefaultDeliverySpec } from './deliverySpec';
import {
  createDefaultPdfMetadata,
  getEnabledSpecFields,
  getPageScale,
  getScreenGrid,
  getScreenSpec,
  pdfFileName,
  planPdfPages,
  validatePdfOptions,
} from './pdfLayout';

const patterns = ['A', 'B', 'C', 'D', 'E'].map((n, i) => createDefaultPattern({ id: `p${i}`, screenName: n }));
const canvases: CanvasProject[] = [
  { id: 'c1', name: 'Main', items: [{ id: 'i', patternId: 'p0', x: 0, y: 0 }] },
  { id: 'c2', name: 'Empty', items: [] },
];

function options(patch: Partial<PdfExportOptions> = {}): PdfExportOptions {
  return {
    layoutMode: 'single_per_page',
    screensPerPage: 2,
    selectedScreenIds: patterns.map((p) => p.id),
    selectedCanvasIds: [],
    includeDeliverySpec: false,
    paperSize: 'A4',
    frameMarginMm: 15,
    metadata: { ...createDefaultPdfMetadata('Lexus'), drawnBy: 'Me' },
    ...patch,
  };
}

describe('planPdfPages', () => {
  it('puts one screen on every page in single mode', () => {
    expect(planPdfPages(options(), patterns, canvases)).toHaveLength(5);
  });

  it('groups screens by screensPerPage in multi mode', () => {
    const pages = planPdfPages(options({ layoutMode: 'multi_per_page', screensPerPage: 2 }), patterns, canvases);
    expect(pages.map((p) => (p.kind === 'screens' ? p.screens.length : 0))).toEqual([2, 2, 1]);
    const four = planPdfPages(options({ layoutMode: 'multi_per_page', screensPerPage: 4 }), patterns, canvases);
    expect(four).toHaveLength(2);
  });

  it('keeps the project order and ignores unselected screens', () => {
    const pages = planPdfPages(options({ selectedScreenIds: ['p3', 'p1'] }), patterns, canvases);
    expect(pages.map((p) => (p.kind === 'screens' ? p.screens[0]?.screenName : ''))).toEqual(['B', 'D']);
  });

  it('makes one page per selected canvas', () => {
    const pages = planPdfPages(options({ selectedScreenIds: [], selectedCanvasIds: ['c1', 'c2'] }), patterns, canvases);
    expect(pages.map((p) => p.kind)).toEqual(['canvas', 'canvas']);
  });

  it('exports screens and canvases together: screens first, then canvases, then the specification', () => {
    const pages = planPdfPages(
      options({ selectedScreenIds: ['p0', 'p1'], selectedCanvasIds: ['c1'], includeDeliverySpec: true }),
      patterns,
      canvases,
    );
    expect(pages.map((p) => p.kind)).toEqual(['screens', 'screens', 'canvas', 'spec']);
  });

  it('adds the delivery specification as the last page, only when there is content', () => {
    const pages = planPdfPages(options({ includeDeliverySpec: true, selectedScreenIds: ['p0'] }), patterns, canvases);
    expect(pages.map((p) => p.kind)).toEqual(['screens', 'spec']);
    expect(planPdfPages(options({ includeDeliverySpec: true, selectedScreenIds: [] }), patterns, canvases)).toEqual([]);
  });
});

describe('validatePdfOptions', () => {
  it('accepts a complete setup', () => {
    expect(validatePdfOptions(options(), patterns, canvases)).toEqual([]);
  });

  it('asks for the required fields and for content', () => {
    const errors = validatePdfOptions(
      options({ selectedScreenIds: [], metadata: { ...createDefaultPdfMetadata(''), version: ' ' } }),
      patterns,
      canvases,
    );
    expect(errors.length).toBe(4);
  });

  it('rejects empty canvases', () => {
    const errors = validatePdfOptions(
      options({ selectedScreenIds: [], selectedCanvasIds: ['c2'] }),
      patterns,
      canvases,
    );
    expect(errors).toEqual(['The canvas "Empty" is empty.']);
  });
});

describe('helpers', () => {
  it('builds the file name from the project name and version', () => {
    expect(pdfFileName({ projectName: 'Lexus Launch / Pixel Map', version: '1.2' })).toBe(
      'PixelMap-Lexus_Launch_Pixel_Map-v1.2.pdf',
    );
    expect(pdfFileName({ projectName: ' ', version: '' })).toBe('PixelMap-project-v1.0.pdf');
  });

  it('defaults the metadata to today and version 1.0', () => {
    const meta = createDefaultPdfMetadata('X', new Date(2026, 9, 3));
    expect(meta).toMatchObject({ projectName: 'X', date: '2026-10-03', version: '1.0', drawnBy: '' });
  });

  it('scales the page geometry from A4', () => {
    expect(getPageScale('A4')).toBe(1);
    expect(getPageScale('A3')).toBeCloseTo(1.414, 2);
  });

  it('describes a screen for the tables', () => {
    const spec = getScreenSpec(createDefaultPattern({ screenName: 'CENTER' }));
    expect(spec).toEqual({
      name: 'CENTER',
      size: '10 x 5 m (10000 x 5000 mm)',
      panelSize: '500 x 500 mm',
      panelResolution: '192 x 192 px',
      configuration: '20 x 10',
      resolution: '3840 x 1920 px',
    });
  });

  it('chooses the grid by the number of screens', () => {
    expect(getScreenGrid(2)).toEqual({ cols: 1, rows: 2, params: 'side' });
    expect(getScreenGrid(4)).toEqual({ cols: 2, rows: 2, params: 'below' });
  });

  it('skips disabled and empty delivery fields', () => {
    const spec = createDefaultDeliverySpec();
    expect(spec.fields.filter((f) => f.label === 'Codec')).toHaveLength(2);
    const fps = spec.fields.find((f) => f.label === 'FPS');
    if (fps) fps.enabled = false;
    spec.fields.push({ id: 'x', label: 'Empty', value: ' ', enabled: true });
    const enabled = getEnabledSpecFields(spec);
    expect(enabled.some((f) => f.label === 'FPS')).toBe(false);
    expect(enabled.some((f) => f.label === 'Empty')).toBe(false);
  });
});
