import { describe, expect, it } from 'vitest';
import { createCablingSetup } from '../lib/cabling/defaults';
import { createCustomPage, createDefaultCover, createPagePicture } from '../lib/customPages';
import { createDefaultPattern } from '../lib/defaults';
import { describeDeletion } from '../lib/deletion';
import { EMPTY_HISTORY } from '../lib/history';
import { projectReducer, type ProjectState } from './projectReducer';

const picture = (id: string) => createPagePicture({ id, fileName: `${id}.png`, width: 10, height: 10, dataUrl: 'data:x' });
const coverPicture = (id: string) => ({ id, dataUrl: 'data:x', width: 1, height: 1 });

function setup(): ProjectState {
  const pattern = createDefaultPattern({ id: 'p1' });
  return {
    projectName: 'Test',
    patterns: [pattern],
    screenGroups: [],
    screenOrder: [{ type: 'screen', id: 'p1' }],
    activeId: 'p1',
    canvases: [{ id: 'c1', name: 'Canvas 1', items: [] }],
    activeCanvasId: 'c1',
    selectedItemIds: [],
    surfaces: [],
    activeSurfaceId: '',
    outputMaps: [], cabling: createCablingSetup(),
    activeOutputMapId: '',
    selectedSliceIds: [],
    cover: createDefaultCover(),
    customPages: [],
    lastDeletion: null,
    deletionCount: 0,
    savedKey: null,
    history: EMPTY_HISTORY,
  };
}

const withPages = (...ids: string[]) =>
  ids.reduce((s, id) => projectReducer(s, { type: 'pages/add', page: createCustomPage(id) }), setup());

const ids = (s: ProjectState) => s.customPages.map((p) => p.id);
const pictureIds = (s: ProjectState) => s.customPages[0]?.pictures.map((p) => p.id);

describe('custom page actions', () => {
  it('adds, updates and duplicates right after the source', () => {
    let s = withPages('a', 'b');
    s = projectReducer(s, { type: 'pages/update', pageId: 'a', patch: { titleKind: 'own', ownTitle: 'Mine' } });
    s = projectReducer(s, { type: 'pages/duplicate', sourceId: 'a', id: 'a2' });
    expect(ids(s)).toEqual(['a', 'a2', 'b']);
    expect(s.customPages[1]).toMatchObject({ titleKind: 'own', ownTitle: 'Mine' });
    expect(projectReducer(s, { type: 'pages/duplicate', sourceId: 'x', id: 'y' })).toBe(s);
  });

  it('adds up to four pictures and replaces, edits, moves and removes them', () => {
    let s = withPages('a');
    const pictures = ['1', '2', '3', '4', '5'].map(picture);
    s = projectReducer(s, { type: 'pages/addPictures', pageId: 'a', pictures });
    expect(pictureIds(s)).toEqual(['1', '2', '3', '4']);
    s = projectReducer(s, { type: 'pages/movePicture', pageId: 'a', pictureId: '2', step: -1 });
    s = projectReducer(s, { type: 'pages/removePicture', pageId: 'a', pictureId: '3' });
    s = projectReducer(s, { type: 'pages/replacePicture', pageId: 'a', pictureId: '4', picture: picture('9') });
    s = projectReducer(s, { type: 'pages/updatePicture', pageId: 'a', pictureId: '9', patch: { name: 'Nine' } });
    expect(pictureIds(s)).toEqual(['2', '1', '9']);
    expect(s.customPages[0]?.pictures[2]?.name).toBe('Nine');
  });

  it('removes a page and puts it back where it was', () => {
    const s = withPages('a', 'b', 'c');
    const removed = projectReducer(s, { type: 'pages/remove', id: 'b' });
    expect(ids(removed)).toEqual(['a', 'c']);
    const deletion = removed.lastDeletion!;
    expect(describeDeletion(deletion)).toEqual({ before: 'Deleted "', name: 'Untitled page', after: '"' });
    const restored = projectReducer(removed, { type: 'history/undo', deletionId: deletion.id });
    expect(restored.customPages).toEqual(s.customPages);
    expect(projectReducer(s, { type: 'pages/remove', id: 'x' })).toBe(s);
  });

  it('removes a picture from a page or the cover and puts it back in its place', () => {
    let s = withPages('a');
    s = projectReducer(s, { type: 'pages/addPictures', pageId: 'a', pictures: ['1', '2', '3'].map(picture) });
    s = projectReducer(s, { type: 'cover/addPictures', pictures: ['c', 'd'].map(coverPicture) });
    for (const action of [
      { type: 'pages/removePicture', pageId: 'a', pictureId: '2' },
      { type: 'cover/removePicture', id: 'c' },
    ] as const) {
      const removed = projectReducer(s, action);
      const restored = projectReducer(removed, { type: 'history/undo' });
      expect([restored.customPages, restored.cover]).toEqual([s.customPages, s.cover]);
    }
    const gone = projectReducer(s, { type: 'pages/removePicture', pageId: 'a', pictureId: '2' });
    expect(describeDeletion(gone.lastDeletion!)).toEqual({ before: 'Removed picture "', name: '2', after: '"' });
    expect(projectReducer(s, { type: 'cover/removePicture', id: 'x' })).toBe(s);
  });

  it('takes back a picture removed from a page that was filled again', () => {
    let s = withPages('a');
    s = projectReducer(s, { type: 'pages/addPictures', pageId: 'a', pictures: ['1', '2', '3', '4'].map(picture) });
    s = projectReducer(s, { type: 'pages/removePicture', pageId: 'a', pictureId: '1' });
    s = projectReducer(s, { type: 'pages/addPictures', pageId: 'a', pictures: [picture('5')] });
    expect(s.lastDeletion).toBeNull();
    s = projectReducer(projectReducer(s, { type: 'history/undo' }), { type: 'history/undo' });
    expect(pictureIds(s)).toEqual(['1', '2', '3', '4']);
  });

  it('fills in pictures that arrive after they were removed', () => {
    let s = withPages('a');
    s = projectReducer(s, { type: 'pages/addPictures', pageId: 'a', pictures: [{ ...picture('1'), dataUrl: '' }] });
    s = projectReducer(s, { type: 'pages/remove', id: 'a' });
    s = projectReducer(s, { type: 'pictures/hydrate', pictures: new Map([['1', 'data:late']]) });
    s = projectReducer(s, { type: 'history/undo' });
    expect(s.customPages[0]?.pictures[0]?.dataUrl).toBe('data:late');
  });

  it('holds no more than 200 pages, however they are added', () => {
    const full = withPages(...Array.from({ length: 200 }, (_, i) => `p${i}`));
    expect(projectReducer(full, { type: 'pages/add', page: createCustomPage('x') })).toBe(full);
    expect(projectReducer(full, { type: 'pages/duplicate', sourceId: 'p0', id: 'y' })).toBe(full);
    const appended = projectReducer(withPages(...ids(full).slice(1)), {
      type: 'project/append',
      patterns: [],
      screenGroups: [],
      screenOrder: [],
      canvases: [],
      surfaces: [],
      outputMaps: [], cabling: createCablingSetup(),
      cover: createDefaultCover(),
      customPages: ['m', 'n'].map(createCustomPage),
    });
    expect([appended.customPages.length, ids(appended).at(-1)]).toEqual([200, 'm']);
    const removed = projectReducer(full, { type: 'pages/remove', id: 'p0' });
    const refilled = projectReducer(removed, { type: 'pages/add', page: createCustomPage('z') });
    const undone = projectReducer(projectReducer(refilled, { type: 'history/undo' }), { type: 'history/undo' });
    expect(ids(undone)).toEqual(ids(full));
  });

  it('keeps the cover', () => {
    let s = projectReducer(setup(), { type: 'cover/update', patch: { enabled: true, kind: 'full' } });
    s = projectReducer(s, { type: 'cover/addPictures', pictures: ['1', '2'].map(coverPicture) });
    s = projectReducer(s, { type: 'cover/movePicture', id: '2', step: -1 });
    s = projectReducer(s, { type: 'cover/replacePicture', id: '1', picture: coverPicture('3') });
    s = projectReducer(s, { type: 'cover/removePicture', id: '2' });
    expect(s.cover).toEqual({ enabled: true, kind: 'full', pictures: [coverPicture('3')] });
  });

  it('takes the cover of an added project only when there is none yet', () => {
    const append = (s: ProjectState, id: string) =>
      projectReducer(s, {
        type: 'project/append',
        patterns: [],
        screenGroups: [],
        screenOrder: [],
        canvases: [],
        surfaces: [],
        outputMaps: [], cabling: createCablingSetup(),
        cover: { enabled: true, kind: 'title', pictures: [coverPicture(id)] },
        customPages: [createCustomPage(id)],
      });
    const first = append(setup(), 'x');
    expect(first.cover.pictures).toEqual([coverPicture('x')]);
    const second = append(first, 'y');
    expect(second.cover.pictures).toEqual([coverPicture('x')]);
    expect(ids(second)).toEqual(['x', 'y']);
  });
});
