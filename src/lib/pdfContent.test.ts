import { describe, expect, it } from 'vitest';
import type { CanvasProject } from '../types/canvas';
import { createCustomPage, createPagePicture } from './customPages';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import {
  getContentRows,
  getInitialSelection,
  summarizeContent,
  toggleContentKinds,
  toggleContentRow,
} from './pdfContent';

const patterns = [createDefaultPattern({ id: 'p', screenName: '' })];
const canvases: CanvasProject[] = [
  { id: 'c1', name: 'Main', items: [{ id: 'i', patternId: 'p', x: 0, y: 0 }] },
  { id: 'c2', name: 'Spare', items: [] },
];
const surfaces = [createDefaultSurface({ id: 's', widthM: 10.5, heightM: 4 })];
const picture = createPagePicture({ id: 'x', fileName: 'mask.png', width: 100, height: 50, dataUrl: 'data:x' });
const customPages = [{ ...createCustomPage('full'), pictures: [picture] }, createCustomPage('empty')];
const rows = getContentRows(patterns, canvases, surfaces, [], 'metric');

describe('getContentRows', () => {
  it('describes every row and disables empty canvases', () => {
    expect(rows.screens[0]).toEqual({ id: 'p', label: 'Untitled', meta: '3840 x 1920 px', disabled: false });
    expect(rows.canvases.map((r) => [r.meta, r.disabled])).toEqual([
      ['1 screen', false],
      ['empty', true],
    ]);
    expect(rows.surfaces[0]?.meta).toBe('10.5 x 4 m');
    expect(getContentRows(patterns, canvases, surfaces, [], 'imperial').surfaces[0]?.meta).toBe('34\' 5" x 13\' 1"');
  });

  it('marks a page with a missing picture, but not while the pictures load', () => {
    const lost = [{ ...createCustomPage('lost'), pictures: [{ ...picture, dataUrl: '' }] }];
    expect(getContentRows(patterns, canvases, surfaces, lost, 'metric').pages[0]).toMatchObject({
      meta: 'file missing',
      warning: true,
    });
    expect(getContentRows(patterns, canvases, surfaces, lost, 'metric', true).pages[0]?.meta).toBe('100 x 50 px');
  });

  it('names a custom page after its picture and disables one without', () => {
    const { pages } = getContentRows(patterns, canvases, surfaces, customPages, 'metric');
    expect(pages).toEqual([
      { id: 'full', label: 'mask', meta: '100 x 50 px', disabled: false },
      { id: 'empty', label: 'Untitled page', meta: 'no picture', disabled: true },
    ]);
    const all = getContentRows(patterns, canvases, surfaces, customPages, 'metric');
    expect(getInitialSelection(all, 'led').pages).toEqual(['full']);
    expect(getInitialSelection(all, 'projection').pages).toEqual(['full']);
  });
});

describe('selection', () => {
  it('starts with the content of the domain the dialog was opened from', () => {
    const selection = (ids: Partial<ReturnType<typeof getInitialSelection>>) => ({
      screens: [],
      canvases: [],
      cabling: [],
      outputs: [],
      surfaces: [],
      pages: [],
      ...ids,
    });
    expect(getInitialSelection(rows, 'led')).toEqual(selection({ screens: ['p'], canvases: ['c1'] }));
    expect(getInitialSelection(rows, 'projection')).toEqual(selection({ surfaces: ['s'] }));
    const maps = [
      { id: 'm1', name: 'Map 1', outputs: 3, pages: 4 },
      { id: 'm2', name: '', outputs: 0, pages: 0 },
    ];
    const withMaps = getContentRows(patterns, canvases, surfaces, [], 'metric', false, maps);
    expect(withMaps.outputs).toEqual([
      { id: 'm1', label: 'Map 1', meta: '3 outputs, 4 pages', disabled: false },
      { id: 'm2', label: 'Untitled', meta: 'no outputs', disabled: true },
    ]);
    expect(getInitialSelection(withMaps, 'led').outputs).toEqual(['m1']);
    expect(getInitialSelection(withMaps, 'projection').outputs).toEqual([]);
  });

  it('does not count empty canvases, so everything can be selected', () => {
    const all = toggleContentKinds(rows, getInitialSelection(rows, 'led'));
    expect(all.canvases).toEqual(['c1']);
    expect(summarizeContent(rows, all)).toEqual({ selected: 3, total: 3, checked: true, indeterminate: false });
  });

  it('selects all of a partly selected set and clears a fully selected one', () => {
    const partly = getInitialSelection(rows, 'led');
    expect(summarizeContent(rows, partly)).toMatchObject({ selected: 2, indeterminate: true });
    const all = toggleContentKinds(rows, partly);
    expect(toggleContentKinds(rows, all)).toEqual(
      { screens: [], canvases: [], cabling: [], outputs: [], surfaces: [], pages: [] },
    );
  });

  it('toggles one section without touching the others', () => {
    const next = toggleContentKinds(rows, getInitialSelection(rows, 'led'), ['surfaces']);
    expect(next).toEqual({ screens: ['p'], canvases: ['c1'], cabling: [], outputs: [], surfaces: ['s'], pages: [] });
  });

  it('lists the cabling plans with the screens of the LED domain', () => {
    const plans = [{ id: 'p|data', screenId: 'p', mode: 'data' as const, label: 'A - data', meta: '9 ports' }];
    const withPlans = getContentRows(patterns, canvases, surfaces, [], 'metric', false, [], plans);
    expect(withPlans.cabling).toEqual([{ id: 'p|data', label: 'A - data', meta: '9 ports', disabled: false }]);
    expect(getInitialSelection(withPlans, 'led').cabling).toEqual(['p|data']);
    expect(getInitialSelection(withPlans, 'projection').cabling).toEqual([]);
    // The section is there without any plan
    expect(summarizeContent(rows, getInitialSelection(rows, 'led'), ['cabling'])).toMatchObject({ total: 0 });
  });

  it('toggles one row', () => {
    const start = getInitialSelection(rows, 'led');
    const off = toggleContentRow(start, 'screens', 'p');
    expect(off.screens).toEqual([]);
    expect(toggleContentRow(off, 'screens', 'p').screens).toEqual(['p']);
  });

  it('leaves a section without selectable rows unchecked', () => {
    const empty = getContentRows(patterns, [canvases[1] as CanvasProject], surfaces, [], 'metric');
    const summary = summarizeContent(empty, getInitialSelection(empty, 'led'), ['canvases']);
    expect(summary).toEqual({ selected: 0, total: 0, checked: false, indeterminate: false });
  });
});
