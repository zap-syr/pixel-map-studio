/** "Unsaved changes": what the reducer keeps as saved against the content of the state. */
import { describe, expect, it } from 'vitest';
import { readSavedState } from '../lib/autosave';
import { createCablingSetup } from '../lib/cabling/defaults';
import { createCustomPage, createPagePicture } from '../lib/customPages';
import { EMPTY_HISTORY } from '../lib/history';
import { createNewProject, isNewProject } from '../lib/newProject';
import { contentKey } from '../lib/projectChanges';
import { createProjectFile, parseProjectFile } from '../lib/projectFile';
import { hydratePictures, stripPictureData } from '../lib/projectPictures';
import type { ProjectData } from '../types/project';
import { getContent, projectReducer, savedKeyOf, type ProjectAction, type ProjectState } from './projectReducer';

const empty: ProjectState = {
  projectName: '',
  patterns: [],
  screenGroups: [],
  screenOrder: [],
  activeId: '',
  canvases: [],
  activeCanvasId: '',
  selectedItemIds: [],
  surfaces: [],
  activeSurfaceId: '',
  outputMaps: [], cabling: createCablingSetup(),
  activeOutputMapId: '',
  selectedSliceIds: [],
  cover: createNewProject().cover,
  customPages: [],
  lastDeletion: null,
  deletionCount: 0,
  savedKey: null,
  history: EMPTY_HISTORY,
};

const open = (project: ProjectData, state = empty) => projectReducer(state, { type: 'project/replace', project });
const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const unsaved = (state: ProjectState) => savedKeyOf(state) !== contentKey(getContent(state));

/** A project with a screen logo, a group, a placed screen and pictures. */
function richProject(): ProjectData {
  const base = createNewProject();
  const screen = base.patterns[0]!;
  const page = createCustomPage('page-1');
  page.pictures = [
    createPagePicture({ id: 'pic-1', fileName: 'mask.png', width: 10, height: 10, dataUrl: 'data:image/png;base64,AAAA' }),
  ];
  return {
    ...base,
    patterns: [
      {
        ...screen,
        removedPanels: ['1,1'],
        customLogoUrl: `data:image/png;base64,${'A'.repeat(2000)}`,
        customLogoName: 'logo.png',
      },
    ],
    screenGroups: [{ id: 'g1', name: 'Main', collapsed: false, screenIds: [screen.id] }],
    screenOrder: [{ type: 'group', id: 'g1' }],
    canvases: [{ ...base.canvases[0]!, items: [{ id: 'i1', patternId: screen.id, x: 5, y: 7 }] }],
    cover: {
      enabled: true,
      kind: 'title',
      pictures: [{ id: 'cover-1', width: 10, height: 10, dataUrl: 'data:image/png;base64,BBBB' }],
    },
    customPages: [page],
  };
}

describe('unsaved changes', () => {
  it('an opened or new project is unchanged, an edit changes it and going back undoes that', () => {
    const opened = open(richProject());
    expect(unsaved(opened)).toBe(false);
    const id = opened.patterns[0]!.id;

    const edited = run(opened, { type: 'update', id, patch: { cols: 7 } });
    expect(unsaved(edited)).toBe(true);
    const back = run(edited, { type: 'update', id, patch: { cols: opened.patterns[0]!.cols } });
    expect(unsaved(back)).toBe(false);
  });

  it('counts every part of the file', () => {
    const opened = open(richProject());
    const canvasItem = opened.canvases[0]!.items[0]!.id;
    const surface = opened.surfaces[0]!.id;
    const actions: ProjectAction[] = [
      { type: 'project/rename', name: 'Other' },
      { type: 'group/rename', id: 'g1', name: 'Side' },
      { type: 'canvas/moveItem', itemId: canvasItem, x: 100, y: 100 },
      { type: 'canvas/rename', id: opened.activeCanvasId, name: 'C' },
      { type: 'surfaces/update', id: surface, patch: { widthM: 3 } },
      { type: 'cover/update', patch: { enabled: false } },
      { type: 'pages/update', pageId: 'page-1', patch: { ownTitle: 'x' } },
      { type: 'update', id: opened.activeId, patch: { customLogoUrl: `data:image/png;base64,${'B'.repeat(2000)}` } },
    ];
    for (const action of actions) expect(unsaved(run(opened, action)), action.type).toBe(true);
  });

  it('ignores selection, folded groups and picture data', () => {
    const opened = open(richProject());
    const changed = run(
      opened,
      { type: 'canvas/selectAll' },
      { type: 'group/toggle', id: 'g1', collapsed: true },
      { type: 'pictures/hydrate', pictures: new Map([['pic-1', 'data:image/png;base64,CCCC']]) },
    );
    expect(unsaved(changed)).toBe(false);
    expect(unsaved({ ...changed, activeId: 'x', activeCanvasId: 'x', activeSurfaceId: 'x' })).toBe(false);
  });

  it('what changed while a save was running stays unsaved', () => {
    const edited = run(open(richProject()), { type: 'project/rename', name: 'Written' });
    const key = contentKey(getContent(edited));
    expect(unsaved(run(edited, { type: 'project/saved', key }))).toBe(false);
    expect(unsaved(run(edited, { type: 'project/rename', name: 'Later' }, { type: 'project/saved', key }))).toBe(true);
  });

  it('adding the content of a file is a change', () => {
    const opened = open(richProject());
    const other = createNewProject();
    const added = run(opened, {
      type: 'project/append',
      patterns: other.patterns,
      screenGroups: [],
      screenOrder: other.screenOrder,
      canvases: other.canvases,
      surfaces: [],
      outputMaps: [], cabling: createCablingSetup(),
      cover: other.cover,
      customPages: [],
    });
    expect(unsaved(added)).toBe(true);
  });

  it('undo of a deletion makes the project unchanged again', () => {
    const opened = open(richProject());
    const removed = run(opened, { type: 'pages/remove', id: 'page-1' });
    expect(unsaved(removed)).toBe(true);
    expect(unsaved(run(removed, { type: 'history/undo' }))).toBe(false);
  });

  it('the dot goes out when undo or redo reaches the saved content, and comes back past it', () => {
    const opened = open(richProject());
    const id = opened.patterns[0]!.id;
    const edited = run(opened, { type: 'update', id, patch: { cols: 7 } });
    const saved = run(edited, { type: 'project/saved', key: contentKey(getContent(edited)) });
    expect([unsaved(saved), saved.history]).toEqual([false, edited.history]);

    const before = run(saved, { type: 'history/undo' });
    expect(unsaved(before)).toBe(true);
    expect(unsaved(run(before, { type: 'history/redo' }))).toBe(false);
  });

  it('survives the autosave: the key of the reloaded project is the same', () => {
    for (const project of [createNewProject(), richProject()]) {
      const state = open(project);
      const data: ProjectData = {
        ...getContent(state),
        activePatternId: state.activeId,
        activeCanvasId: state.activeCanvasId,
        activeSurfaceId: state.activeSurfaceId,
        activeOutputMapId: state.activeOutputMapId,
      };
      const text = JSON.stringify({ ...createProjectFile(stripPictureData(data)), savedKey: state.savedKey });
      const result = parseProjectFile(text, undefined, true);
      if (!result.ok) throw new Error(result.error);
      expect(readSavedState(JSON.parse(text)).savedKey).toBe(state.savedKey);
      expect(contentKey(result.project)).toBe(state.savedKey);
      expect(contentKey(hydratePictures(result.project, new Map()))).toBe(state.savedKey);
    }
  });

  it('an autosave without the key, as of 1.0.0, has none', () => {
    expect(readSavedState(createProjectFile(createNewProject())).savedKey).toBeNull();
    expect(readSavedState('not an autosave').savedKey).toBeNull();
  });
});

describe('new project', () => {
  it('is the project of a first start, with fresh ids', () => {
    const a = createNewProject();
    expect(a.name).toBe('Untitled project');
    expect([a.patterns.length, a.canvases.length, a.surfaces.length, a.customPages.length]).toEqual([1, 1, 1, 0]);
    expect(a.cover.pictures).toEqual([]);
    expect(createNewProject().patterns[0]!.id).not.toBe(a.patterns[0]!.id);
  });

  it('replaces everything, surfaces, cover and pages included, and is unchanged', () => {
    const state = open(createNewProject(), open(richProject()));
    expect(state.customPages).toEqual([]);
    expect(state.cover.pictures).toEqual([]);
    expect(state.screenGroups).toEqual([]);
    expect(unsaved(state)).toBe(false);
  });

  it('belongs to the file it was opened from or last saved to, and a new one to none', () => {
    const first = { id: 'a', name: 'A.smstudio', revision: 'r1' };
    const second = { id: 'b', name: 'B.smstudio', revision: 'r2' };
    const opened = run(empty, { type: 'project/replace', project: richProject(), file: first });
    expect(opened.file).toEqual(first);
    // Neither a new name nor added screens move it
    const renamed = run(opened, { type: 'project/rename', name: 'Other' });
    expect(renamed.file).toEqual(first);
    const saved = run(renamed, { type: 'project/saved', key: contentKey(getContent(renamed)), file: second });
    expect(saved.file).toEqual(second);
    expect(run(saved, { type: 'project/replace', project: createNewProject() }).file).toBeUndefined();

    for (const file of [second, { ...second, repaired: true }]) {
      const autosaved = JSON.stringify({ ...createProjectFile(createNewProject()), file });
      expect(readSavedState(JSON.parse(autosaved)).file).toEqual(file);
    }
    // Without a revision nothing says which content the project is based on
    for (const file of [undefined, { id: 1, name: 'x', revision: 'r' }, { id: 'a', name: 'x' }]) {
      expect(readSavedState({ file }).file).toBeUndefined();
    }
  });

  it('is not saved while its file does not hold what it is based on', () => {
    const file = { id: 'a', name: 'A.smstudio', revision: 'r1' };
    const opened = run(empty, { type: 'project/replace', project: richProject(), file });
    const away = run(opened, { type: 'project/checked', file, same: false });
    expect(unsaved(away)).toBe(true);
    // The drive is back with the same content
    const back = run(away, { type: 'project/checked', file, same: true });
    expect(unsaved(back)).toBe(false);
    // What was changed meanwhile stays unsaved
    expect(unsaved(run(away, { type: 'project/rename', name: 'Other' }, { type: 'project/checked', file, same: true }))).toBe(true);
    // A check that was overtaken by a save says nothing, and a save ends the finding
    const older = { ...file, revision: 'older' };
    expect(unsaved(run(opened, { type: 'project/checked', file: older, same: false }))).toBe(false);
    const saved = run(away, { type: 'project/saved', key: contentKey(getContent(away)), file: { ...file } });
    expect(unsaved(saved)).toBe(false);
  });

  it('keeps over a restart that its file did not hold it, until a check finds it does', () => {
    const file = { id: 'a', name: 'A.smstudio', revision: 'r1' };
    const project = richProject();
    const opened = run(empty, { type: 'project/replace', project, file });
    const autosave = { savedKey: opened.savedKey, file };
    const restore = (extra: object) => ({ ...opened, ...readSavedState({ ...autosave, ...extra }) });

    const outdated = restore({ outdated: true });
    expect(unsaved(outdated)).toBe(true);
    const checked = run(outdated, { type: 'project/checked', file: outdated.file!, same: true });
    expect([unsaved(checked), checked.unchecked]).toEqual([false, undefined]);

    // Without the mark, as in an autosave written before there was one: saved, but not yet proven
    const plain = restore({});
    expect([unsaved(plain), plain.unchecked]).toEqual([false, plain.file]);
    expect(run(plain, { type: 'project/checked', file: plain.file!, same: true }).unchecked).toBeUndefined();
    // Of 1.0.0, which had neither a key nor a file
    expect(readSavedState({})).toEqual({ savedKey: null, file: undefined });
  });

  it('is recognized whatever its ids are, until something is changed', () => {
    const project = createNewProject();
    expect(isNewProject(project)).toBe(true);
    expect(isNewProject({ ...project, name: 'Show' })).toBe(false);
    expect(isNewProject({ ...project, patterns: [{ ...project.patterns[0]!, rows: 3 }] })).toBe(false);
    expect(isNewProject(richProject())).toBe(false);
  });

  it('is recognized when its surface was made in feet, whatever the units are now', () => {
    const project = createNewProject({}, {}, undefined, 'imperial');
    expect(project.surfaces[0]).toMatchObject({ widthM: 9.144, heightM: 3.6576, cellM: 0.9144 });
    expect(isNewProject(project)).toBe(true);
    expect(isNewProject({ ...project, surfaces: [{ ...project.surfaces[0]!, widthM: 9 }] })).toBe(false);
  });
});
