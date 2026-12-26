import { describe, expect, it } from 'vitest';
import type { PagePicture } from '../types/customPage';
import {
  applyBasedOn,
  basedOnValue,
  createCustomPage,
  createPagePicture,
  getBasedOnChoices,
  getBasedOnNote,
  getPageBlocks,
  getPageLabel,
  getPageMeta,
  getPanelCount,
  getSheetTitle,
  pageSizeCodec,
  parseBasedOnValue,
  smallestPageSize,
  withNewFile,
  type SourceProject,
} from './customPages';
import { PAIR_LIMITS } from './customPageFile';
import { createDefaultPattern, createDefaultSurface } from './defaults';
import { M_PER_INCH } from './units';

const file = { id: 'f1', fileName: 'stage.mask.png', width: 1000, height: 500, dataUrl: 'data:x' };
const picture = (patch: Partial<PagePicture> = {}): PagePicture => ({ ...createPagePicture(file), ...patch });

const pattern = createDefaultPattern({ id: 'p', screenName: 'Main', cols: 2, rows: 1, panelResX: 500, panelResY: 500 });
const project: SourceProject = {
  patterns: [pattern],
  canvases: [{ id: 'c', name: 'Spare', items: [] }],
  surfaces: [createDefaultSurface({ id: 's', name: 'Wall' })],
};

describe('pages and pictures', () => {
  it('names a picture after its file and a page after its first picture', () => {
    expect(picture().name).toBe('stage.mask');
    const page = createCustomPage('a');
    expect([getPageLabel(page), getPageMeta(page)]).toEqual(['Untitled page', 'no picture']);
    const one = { ...page, pictures: [picture({ name: ' ' })] };
    expect([getPageLabel(one), getPageMeta(one)]).toEqual(['Untitled', '1000 x 500 px']);
    expect(getPageMeta({ ...page, pictures: [picture(), picture()] })).toBe('2 pictures');
  });

  it('takes the sheet title from the choice or the own text', () => {
    expect(getSheetTitle({ titleKind: 'mask', ownTitle: 'Mine' })).toBe('Screen Mask');
    expect(getSheetTitle({ titleKind: 'own', ownTitle: 'Mine' })).toBe('Mine');
  });

  it('keeps typed data and a typed name when the file is replaced', () => {
    const next = { id: 'f2', fileName: 'other.png', width: 10, height: 20, dataUrl: 'data:y' };
    expect(withNewFile(picture(), next)).toMatchObject({ id: 'f2', name: 'other', width: 10 });
    expect(withNewFile(picture({ name: 'Typed', size: { w: 3, h: null } }), next)).toMatchObject({
      name: 'Typed',
      size: { w: 3, h: null },
    });
  });
});

describe('based on', () => {
  const based = (from: PagePicture, source: PagePicture['basedOn']): PagePicture => ({
    ...from,
    ...applyBasedOn(from, source, project),
  });
  const screen = { kind: 'screen', id: 'p' } as const;
  const surface = { kind: 'surface', id: 's' } as const;

  it('fills the screen data once, and "Nothing" changes no field', () => {
    const filled = based(picture(), screen);
    expect(filled).toMatchObject({
      size: { w: 1, h: 0.5 },
      panelSize: { w: 500, h: 500 },
      panelRes: { w: 500, h: 500 },
    });
    expect(based(filled, null)).toEqual({ ...filled, basedOn: null });
  });

  it('clears or replaces what the previous source filled in', () => {
    for (const from of [based(picture(), screen), based(based(picture(), screen), null)]) {
      const next = based(from, surface);
      expect(next.size).not.toEqual(from.size);
      expect([next.panelSize, next.panelRes]).toEqual([
        { w: null, h: null },
        { w: null, h: null },
      ]);
    }
  });

  it('keeps what the user typed or changed', () => {
    const typed = { ...picture(), panelRes: { w: 111, h: null } };
    const changed = { ...based(typed, screen), size: { w: 7, h: 0.5 } };
    expect(changed.panelRes).toEqual({ w: 111, h: null });
    const next = based(changed, surface);
    expect([next.size, next.panelRes, next.panelSize]).toEqual([
      { w: 7, h: 0.5 },
      { w: 111, h: null },
      { w: null, h: null },
    ]);
    // An empty canvas knows nothing: typed data stays
    expect(based(typed, { kind: 'canvas', id: 'c' }).panelRes).toEqual(typed.panelRes);
  });

  it('lists every source, and a removed one while it is chosen', () => {
    const choices = getBasedOnChoices(project, { kind: 'surface', id: 'gone' });
    expect(choices.map((c) => c.label)).toEqual([
      'Nothing',
      'Screen: Main',
      'Canvas: Spare',
      'Surface: Wall',
      'Surface: removed',
    ]);
    expect(choices[2]?.disabled).toBe(true);
    expect(parseBasedOnValue(basedOnValue({ kind: 'canvas', id: 'a:b' }))).toEqual({ kind: 'canvas', id: 'a:b' });
    expect(parseBasedOnValue('none')).toBeNull();
  });

  it('warns when the picture does not match or the source is gone', () => {
    const based = picture({ basedOn: { kind: 'screen', id: 'p' } });
    expect(getBasedOnNote(based, project).warning).toBe(false);
    expect(getBasedOnNote({ ...based, width: 999 }, project)).toEqual({
      text: 'Screen is 1000 x 500 px, the picture does not match.',
      warning: true,
    });
    expect(getBasedOnNote(picture({ basedOn: { kind: 'screen', id: 'x' } }), project).text).toBe(
      'Screen is no longer in the project, the data stays.',
    );
  });
});

describe('printed data', () => {
  it('counts panels only when both halves divide evenly', () => {
    expect(getPanelCount(picture({ panelRes: { w: 100, h: 100 } }))).toEqual({ panels: '10 x 5' });
    expect(getPanelCount(picture({ panelRes: { w: 100, h: 300 } }))).toEqual({
      reason: 'Not a whole number of panels',
    });
    expect(getPanelCount(picture({ panelRes: { w: 100, h: null } }))).toEqual({ reason: 'Needs a panel resolution' });
  });

  it('prints the resolution first, then filled pairs and own fields with a value', () => {
    expect(getPageBlocks(picture(), 'metric')).toEqual([['Resolution', '1000 x 500 px']]);
    const full = picture({
      size: { w: 2.5, h: 1 },
      panelSize: { w: 500, h: null },
      panelRes: { w: 100, h: 100 },
      fields: [
        { id: '1', name: 'Pitch', value: '2.6 mm' },
        { id: '2', name: 'Empty', value: '  ' },
        { id: '3', name: ' ', value: 'nameless' },
      ],
    });
    expect(getPageBlocks({ ...full, size: { w: 8, h: 4 } }, 'imperial')).toContainEqual(['Size', '26\' 3" x 13\' 1"']);
    expect(getPageBlocks(full, 'metric')).toEqual([
      ['Resolution', '1000 x 500 px'],
      ['Size', '2.5 x 1 m'],
      ['Panels (W x H)', '10 x 5'],
      ['Panel resolution', '100 x 100 px'],
      ['Pitch', '2.6 mm'],
    ]);
  });
});

describe('the size fields', () => {
  const rules = (units: 'metric' | 'imperial') => ({
    ...PAIR_LIMITS.size,
    min: smallestPageSize(units, PAIR_LIMITS.size.min),
  });

  it('holds what is typed or stepped in feet to the millimeter, and leaves a read value alone', () => {
    const codec = pageSizeCodec('imperial');
    // 1.23456 m reads 4' 1": typing that, or going up and down, is no new value, so the field puts it back
    for (const next of [codec.check('4\' 1"', rules('imperial')), codec.check('4.083', rules('imperial'))]) {
      expect(next.kind === 'ok' && codec.same(next.value, 1.23456)).toBe(true);
    }
    expect(codec.keepsOriginal).toBe(true);
    expect(codec.check('4\' 2"', rules('imperial'))).toEqual({ kind: 'ok', value: 1.27 });
    expect(pageSizeCodec('metric').check('1.23456', rules('metric'))).toEqual({ kind: 'ok', value: 1.23456 });
  });

  it('names an inch as the smallest size in feet', () => {
    const codec = pageSizeCodec('imperial');
    expect(codec.check('0', rules('imperial'))).toEqual({ kind: 'error', message: 'min 1"' });
    expect(codec.step(M_PER_INCH, -1, rules('imperial'))).toBe(0.025);
    expect(pageSizeCodec('metric').check('0', rules('metric'))).toEqual({ kind: 'error', message: 'min 0.001' });
  });
});
