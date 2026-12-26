import { describe, expect, it } from 'vitest';
import { createDefaultPattern, createDefaultSurface } from '../lib/defaults';
import { getProjectorGroups } from '../lib/projectorList';
import type { CanvasProject } from '../types/canvas';
import type { PdfExportOptions } from '../types/pdf';
import { createDefaultDeliverySpec } from './deliverySpec';
import {
  createDefaultPdfMetadata,
  getEnabledSpecFields,
  getPageScale,
  getScreenSpec,
  getSurfaceSpec,
  getAddressProblem,
  getWebLink,
  pdfFileName,
  planPdfPages,
  validatePdfOptions,
} from './pdfLayout';

const patterns = ['A', 'B', 'C', 'D', 'E'].map((n, i) => createDefaultPattern({ id: `p${i}`, screenName: n }));
const canvases: CanvasProject[] = [
  { id: 'c1', name: 'Main', items: [{ id: 'i', patternId: 'p0', x: 0, y: 0 }] },
  { id: 'c2', name: 'Empty', items: [] },
];
const surfaces = ['S1', 'S2'].map((n, i) => createDefaultSurface({ id: `s${i}`, name: n }));

function options(patch: Partial<PdfExportOptions> = {}): PdfExportOptions {
  return {
    layoutMode: 'single_per_page',
    screensPerPage: 2,
    selectedScreenIds: patterns.map((p) => p.id),
    selectedCanvasIds: [],
    selectedCablingIds: [],
    selectedOutputMapIds: [],
    selectedSurfaceIds: [],
    selectedPageIds: [],
    includeCover: false,
    coverKind: 'title',
    coverPictures: [],
    includeDeliverySpec: false,
    paperSize: 'A4',
    linkText: '',
    linkUrl: '',
    metadata: { ...createDefaultPdfMetadata('Lexus'), drawnBy: 'Me' },
    units: 'metric',
    ...patch,
  };
}

describe('planPdfPages', () => {
  it('puts one screen on every page in single mode', () => {
    expect(planPdfPages(options(), patterns, canvases, surfaces)).toHaveLength(5);
  });

  it('groups screens by screensPerPage in multi mode', () => {
    const two = options({ layoutMode: 'multi_per_page', screensPerPage: 2 });
    const pages = planPdfPages(two, patterns, canvases, surfaces);
    expect(pages.map((p) => (p.kind === 'screens' ? p.screens.length : 0))).toEqual([2, 2, 1]);
    const fourUp = options({ layoutMode: 'multi_per_page', screensPerPage: 4 });
    const four = planPdfPages(fourUp, patterns, canvases, surfaces);
    expect(four).toHaveLength(2);
  });

  it('keeps the project order and ignores unselected screens', () => {
    const pages = planPdfPages(options({ selectedScreenIds: ['p3', 'p1'] }), patterns, canvases, surfaces);
    expect(pages.map((p) => (p.kind === 'screens' ? p.screens[0]?.screenName : ''))).toEqual(['B', 'D']);
  });

  it('makes one page per selected canvas', () => {
    const both = options({ selectedScreenIds: [], selectedCanvasIds: ['c1', 'c2'] });
    const pages = planPdfPages(both, patterns, canvases, surfaces);
    expect(pages.map((p) => p.kind)).toEqual(['canvas', 'canvas']);
  });

  it('orders the pages: screens, canvases, surfaces, then the specification', () => {
    const pages = planPdfPages(
      options({
        selectedScreenIds: ['p0', 'p1'],
        selectedCanvasIds: ['c1'],
        selectedSurfaceIds: ['s1', 's0'],
        includeDeliverySpec: true,
      }),
      patterns,
      canvases,
      surfaces,
    );
    expect(pages.map((p) => p.kind)).toEqual(['screens', 'screens', 'canvas', 'surface', 'surface', 'spec']);
    // In list order, not in the order of the selection
    expect(pages.flatMap((p) => (p.kind === 'surface' ? [p.surface.id] : []))).toEqual(['s0', 's1']);
  });

  it('accepts a document of surfaces only', () => {
    const only = options({ selectedScreenIds: [], selectedSurfaceIds: ['s0'] });
    expect(validatePdfOptions(only, patterns, canvases, surfaces)).toEqual([]);
  });

  it('puts the cover first, only when there is content', () => {
    const one = options({ includeCover: true, includeDeliverySpec: true, selectedScreenIds: ['p0'] });
    expect(planPdfPages(one, patterns, canvases, surfaces).map((p) => p.kind)).toEqual(['cover', 'screens', 'spec']);
    expect(planPdfPages({ ...one, selectedScreenIds: [] }, patterns, canvases, surfaces)).toEqual([]);
  });

  it('asks for the picture of a full page cover', () => {
    const full = options({ includeCover: true, coverKind: 'full' });
    expect(validatePdfOptions(full, patterns, canvases, surfaces)).toEqual(['Add a picture for the full page cover.']);
    const picture = { id: 'p', dataUrl: 'data:image/png;base64,AAAA', width: 1, height: 1 };
    expect(validatePdfOptions({ ...full, coverPictures: [picture] }, patterns, canvases, surfaces)).toEqual([]);
    // A picture that was not found is not printed
    const lost = { ...full, coverPictures: [{ ...picture, dataUrl: '' }] };
    expect(validatePdfOptions(lost, patterns, canvases, surfaces)).toHaveLength(1);
    // While they load, nothing is called missing and nothing is exported
    const loading = { ...lost, picturesLoading: true };
    expect(validatePdfOptions(loading, patterns, canvases, surfaces)).toEqual(['The pictures are still loading.']);
    expect(validatePdfOptions({ ...full, includeCover: false }, patterns, canvases, surfaces)).toEqual([]);
  });

  it('adds the delivery specification as the last page, only when there is content', () => {
    const one = options({ includeDeliverySpec: true, selectedScreenIds: ['p0'] });
    expect(planPdfPages(one, patterns, canvases, surfaces).map((p) => p.kind)).toEqual(['screens', 'spec']);
    const none = options({ includeDeliverySpec: true, selectedScreenIds: [] });
    expect(planPdfPages(none, patterns, canvases, surfaces)).toEqual([]);
  });
});

describe('validatePdfOptions', () => {
  it('accepts a complete setup', () => {
    expect(validatePdfOptions(options(), patterns, canvases, surfaces)).toEqual([]);
  });

  it('asks for the required fields and for content', () => {
    const errors = validatePdfOptions(
      options({ selectedScreenIds: [], metadata: { ...createDefaultPdfMetadata(''), version: ' ' } }),
      patterns,
      canvases,
      surfaces,
    );
    expect(errors.length).toBe(4);
  });

  it('rejects empty canvases', () => {
    const errors = validatePdfOptions(
      options({ selectedScreenIds: [], selectedCanvasIds: ['c2'] }),
      patterns,
      canvases,
      surfaces,
    );
    expect(errors).toEqual(['The canvas "Empty" is empty.']);
  });
});

describe('helpers', () => {
  it('builds the file name from the project name and version', () => {
    expect(pdfFileName({ projectName: 'Lexus Launch / Pixel Map', version: '1.2' })).toBe(
      'ScreenMap-Lexus_Launch_Pixel_Map-v1.2.pdf',
    );
  });

  it('leaves nothing for an empty value in the file name, separators included', () => {
    const meta = { projectName: 'Tour', version: '2', companyName: ' ', date: '' };
    expect(pdfFileName(meta, '{company}-{project}')).toBe('Tour.pdf');
    expect(pdfFileName(meta, '{project} - {company} - {date}')).toBe('Tour.pdf');
    expect(pdfFileName(meta, '{project}-{company}-v{version}')).toBe('Tour-v2.pdf');
    expect(pdfFileName(meta, '{project} ({company})')).toBe('Tour.pdf');
    expect(pdfFileName({ ...meta, version: ' ' })).toBe('ScreenMap-Tour.pdf');
    expect(pdfFileName({ projectName: ' ', version: '' })).toBe('ScreenMap-project.pdf');
    expect(pdfFileName(meta, '{company} {date}')).toBe('file.pdf');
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
    const spec = getScreenSpec(createDefaultPattern({ screenName: 'CENTER' }), 'metric');
    expect(getScreenSpec(createDefaultPattern(), 'imperial')).toMatchObject({
      size: '32\' 10" x 16\' 5"',
      sizeMm: '10000 x 5000 mm',
      panelSize: '500 x 500 mm',
    });
    expect(spec).toEqual({
      name: 'CENTER',
      size: '10 x 5 m',
      sizeMm: '10000 x 5000 mm',
      panelSize: '500 x 500 mm',
      panelResolution: '192 x 192 px',
      configuration: '20 x 10',
      resolution: '3840 x 1920 px',
    });
  });

  it('links only http and https addresses, percent encoded', () => {
    expect(getWebLink(' https://example.com/a?b=1 ')).toBe('https://example.com/a?b=1');
    expect(getWebLink('HTTP://example.com')).toBe('http://example.com/');
    expect(getWebLink('https://example.com/my files/\u0444')).toBe('https://example.com/my%20files/%D1%84');
    for (const bad of ['', 'https://', 'example.com', 'ftp://example.com', 'javascript:alert(1)', 'https://a b']) {
      expect(getWebLink(bad)).toBeNull();
    }
  });

  it('names the real problem of an address', () => {
    expect(getAddressProblem('  ')).toBeNull();
    expect(getAddressProblem(' http://example.com/a b ')).toBeNull();
    expect(getAddressProblem('example.com')).toContain('must start with http:// or https://');
    expect(getAddressProblem('https://a b')).toContain('not a valid address');
  });

  it('describes a simple surface without projector facts', () => {
    expect(getSurfaceSpec(createDefaultSurface(), 'imperial').size).toBe('32\' 10" x 13\' 1"');
    expect(getSurfaceSpec(createDefaultSurface({ name: 'Wall' }), 'metric')).toEqual({
      name: 'Wall',
      size: '10 x 4 m',
      resolution: '2700 x 1080 px',
      pixelSize: '3.7 mm',
      projectors: null,
    });
  });

  it('describes the projectors of a split surface like the app does', () => {
    const surface = createDefaultSurface({ mode: 'projectors', across: 2, down: 2, autoOverlap: false });
    const split = getSurfaceSpec(surface, 'metric').projectors;
    expect(split).toMatchObject({ grid: '2 x 2', overlap: '15%', throwRatio: '1.2 : 1', seamTitle: 'Blend' });
    expect(split?.rows.map((r) => r.name)).toEqual(['PJ 1', 'PJ 2', 'PJ 3', 'PJ 4']);
    expect(split?.rows[0]?.seam).toBe('288 px right, 180 px bottom');
    expect(split?.rows.map((r) => r.position)).toEqual(getProjectorGroups([surface])[0]?.rows.map((r) => r.position));
  });

  it('writes a dash for a projector without neighbors', () => {
    const surface = createDefaultSurface({ mode: 'projectors', across: 1, down: 1, blendRamps: false });
    const split = getSurfaceSpec(surface, 'metric').projectors;
    expect(split?.seamTitle).toBe('Overlap');
    expect(split?.rows[0]?.seam).toBe('-');
  });

  it('names a screen or surface with a blank name', () => {
    expect(getScreenSpec(createDefaultPattern({ screenName: '   ' }), 'metric').name).toBe('Untitled');
    expect(getSurfaceSpec(createDefaultSurface({ name: ' ' }), 'metric').name).toBe('Untitled');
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
