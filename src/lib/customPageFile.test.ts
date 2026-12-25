import { describe, expect, it } from 'vitest';
import type { ProjectData } from '../types/project';
import { isPictureDataUrl } from './customPageFile';
import { createCablingSetup } from './cabling/defaults';
import { createCustomPage, createDefaultCover, createPagePicture } from './customPages';
import { createDefaultPattern } from './defaults';
import { createProjectFile, getTakenIds, parseProjectFile, remapForMerge } from './projectFile';
import { collectPictures, countMissingPictures, hydratePictures, stripPictureData } from './projectPictures';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ';

function counter(): () => string {
  let n = 0;
  return () => `gen-${++n}`;
}

function sample(): ProjectData {
  const picture = {
    ...createPagePicture({ id: 'pic', fileName: 'mask.png', width: 100, height: 50, dataUrl: PNG }),
    basedOn: { kind: 'screen' as const, id: 'p1' },
    size: { w: 2, h: null },
    panelRes: { w: 10, h: 10 },
    fields: [{ id: 'f', name: 'Pitch', value: '2.6' }],
  };
  return {
    name: 'P',
    patterns: [createDefaultPattern({ id: 'p1' })],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: 'p1' }],
    canvases: [{ id: 'c1', name: 'C', items: [] }],
    activePatternId: 'p1',
    activeCanvasId: 'c1',
    surfaces: [],
    activeSurfaceId: '',
    outputMaps: [], cabling: createCablingSetup(),
    activeOutputMapId: '',
    cover: { enabled: true, kind: 'full', pictures: [{ id: 'cov', dataUrl: PNG, width: 4, height: 3 }] },
    customPages: [{ ...createCustomPage('page'), titleKind: 'own', ownTitle: 'Mine', pictures: [picture] }],
  };
}

const parse = (file: unknown, withoutData = false) => {
  const result = parseProjectFile(JSON.stringify(file), counter(), withoutData);
  if (!result.ok) throw new Error(result.error);
  return result;
};

describe('cover and custom pages in a project file', () => {
  it('imports exactly what was exported', () => {
    const data = sample();
    const result = parse(createProjectFile(data));
    expect(result.project.cover).toEqual(data.cover);
    expect(result.project.customPages).toEqual(data.customPages);
    expect(result.warnings).toEqual([]);
  });

  it('loads a file without them', () => {
    const { cover: _cover, customPages: _pages, ...old } = createProjectFile(sample());
    const result = parse(old);
    expect(result.project.cover).toEqual(createDefaultCover());
    expect(result.project.customPages).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it('accepts only PNG and JPEG data that starts like its type', () => {
    expect(isPictureDataUrl(PNG)).toBe(true);
    expect(isPictureDataUrl(PNG.replace('image/png', 'image/jpeg'))).toBe(false);
    expect(isPictureDataUrl('data:image/svg+xml;base64,AAAA')).toBe(false);
    expect(isPictureDataUrl('https://example.com/a.png')).toBe(false);
  });

  it('keeps a picture with bad data as missing and resets bad fields, with warnings', () => {
    const file = createProjectFile(sample()) as unknown as {
      customPages: Array<{ titleKind: string; pictures: Array<Record<string, unknown>> }>;
    };
    const page = file.customPages[0]!;
    page.titleKind = 'poster';
    Object.assign(page.pictures[0]!, { dataUrl: 'nope', panelRes: { w: -1, h: 'x' }, basedOn: 5 });
    page.pictures.push({ id: 'bad', width: 0, height: 5 });
    const result = parse(file);
    const [picture, ...rest] = result.project.customPages[0]!.pictures;
    expect(rest).toEqual([]);
    expect(picture).toMatchObject({ dataUrl: '', panelRes: { w: null, h: null }, basedOn: null });
    expect(result.warnings).toHaveLength(4);
  });

  it('does not warn about absent data in the autosave', () => {
    const stripped = stripPictureData(sample());
    expect(parse(createProjectFile(stripped), true).warnings).toEqual([]);
  });

  it('gives conflicting pages new ids, keeps equal pictures shared and re-links "Based on"', () => {
    const current = sample();
    const incoming = sample();
    const merged = remapForMerge(incoming, getTakenIds(current), counter());
    const page = merged.customPages[0]!;
    expect(page.id).not.toBe('page');
    expect(page.pictures[0]?.id).toBe('pic');
    expect(page.pictures[0]?.basedOn?.id).toBe(merged.patterns[0]?.id);

    const changed = sample();
    changed.customPages[0]!.pictures[0]!.dataUrl = `${PNG}AAAA`;
    const other = remapForMerge(changed, getTakenIds(current), counter());
    expect(other.customPages[0]?.pictures[0]?.id).not.toBe('pic');
  });
});

describe('picture data of a project', () => {
  it('counts missing pictures and keeps what is known about them in the file', () => {
    const stripped = stripPictureData(sample());
    expect([countMissingPictures(sample()), countMissingPictures(stripped)]).toEqual([0, 2]);
    const picture = parse(createProjectFile(stripped)).project.customPages[0]?.pictures[0];
    expect(picture).toMatchObject({ id: 'pic', name: 'mask', width: 100, height: 50, dataUrl: '' });
  });

  it('is collected, left out and put back', () => {
    const data = sample();
    const pictures = collectPictures(data);
    expect([...pictures.keys()]).toEqual(['cov', 'pic']);
    const stripped = stripPictureData(data);
    expect(JSON.stringify(stripped)).not.toContain('base64');
    expect(hydratePictures(stripped, pictures)).toEqual(data);
    expect(hydratePictures(stripped, new Map()).cover.pictures[0]?.dataUrl).toBe('');
  });
});
