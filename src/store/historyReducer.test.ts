/** Undo and redo through the reducer: grouping, no-ops, limits and what a step brings back. */
import { describe, expect, it } from 'vitest';
import { createCablingSetup, createPanelPower } from '../lib/cabling/defaults';
import { dropPresetSource } from '../lib/cabling/panelPresets';
import { createCustomPage, createPagePicture } from '../lib/customPages';
import { createDefaultPattern } from '../lib/defaults';
import { EMPTY_HISTORY, HISTORY_LIMIT, HISTORY_PICTURE_LIMIT, NO_STAMP, type Stamp } from '../lib/history';
import { createNewProject } from '../lib/newProject';
import { createPictureAutosave } from '../lib/pictureAutosave';
import { contentKey } from '../lib/projectChanges';
import { collectPictures } from '../lib/projectPictures';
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
  cover: { enabled: false, kind: 'title', pictures: [] },
  customPages: [],
  lastDeletion: null,
  deletionCount: 0,
  savedKey: null,
  history: EMPTY_HISTORY,
};

const open = () => projectReducer(empty, { type: 'project/replace', project: createNewProject() });
const run = (state: ProjectState, ...actions: ProjectAction[]) => actions.reduce(projectReducer, state);
const undo = (state: ProjectState) => run(state, { type: 'history/undo' });
const redo = (state: ProjectState) => run(state, { type: 'history/redo' });
const rename = (name: string, stamp?: Partial<Stamp>): ProjectAction => ({
  type: 'project/rename',
  name,
  ...(stamp && { stamp: { ...NO_STAMP, ...stamp } }),
});
const key = (state: ProjectState) => contentKey(getContent(state));
const steps = (state: ProjectState) => [state.history.past.length, state.history.future.length];

/** A project with one screen placed on the canvas. */
function placed(): ProjectState {
  const state = open();
  return run(state, { type: 'canvas/addItem', itemId: 'i1', patternId: state.activeId });
}

describe('steps', () => {
  it('takes back and repeats one change at a time, with the active item and the selection', () => {
    const start = open();
    const added = run(start, { type: 'add', pattern: createDefaultPattern({ id: 'b', screenName: 'B' }) });
    expect(added.activeId).toBe('b');

    const undone = undo(added);
    expect([undone.patterns, undone.activeId]).toEqual([start.patterns, start.activeId]);
    const redone = redo(undone);
    expect([redone.patterns, redone.activeId]).toEqual([added.patterns, 'b']);
    // Nothing left either way
    expect(redo(redone)).toBe(redone);
    expect(undo(start)).toBe(start);
  });

  it('a new change drops what could be redone', () => {
    const s = undo(run(open(), rename('a'), rename('b')));
    expect(steps(s)).toEqual([1, 1]);
    expect(steps(run(s, rename('c')))).toEqual([2, 0]);
  });

  it('makes one step of the actions of one event', () => {
    const s = run(open(), rename('a', { tick: 1 }), rename('b', { tick: 1 }), rename('c', { tick: 2 }));
    expect(steps(s)).toEqual([2, 0]);
    expect(undo(s).projectName).toBe('b');
  });

  it('makes one step of a drag, however many events it has', () => {
    const start = placed();
    const move = (x: number, tick: number): ProjectAction => ({
      type: 'canvas/moveItem',
      itemId: 'i1',
      x,
      y: 0,
      stamp: { ...NO_STAMP, tick, group: 'gesture:1' },
    });
    const dragged = run(start, move(5, 1), move(9, 2), move(20, 3));
    expect(dragged.history.past.length).toBe(start.history.past.length + 1);
    expect(undo(dragged).canvases).toEqual(start.canvases);
    expect(redo(undo(dragged)).canvases[0]?.items[0]?.x).toBe(20);
  });

  it('leaves no step for a drag that ends where it began, and keeps what could be redone', () => {
    const start = undo(run(placed(), rename('later')));
    const move = (x: number): ProjectAction => ({
      type: 'canvas/moveItem',
      itemId: 'i1',
      x,
      y: 0,
      stamp: { ...NO_STAMP, tick: x + 1, group: 'gesture:2' },
    });
    const s = run(start, move(40), move(0));
    expect(steps(s)).toEqual(steps(start));
    expect(redo(s).projectName).toBe('later');
  });

  it('takes everything a field did back on Escape, over several stretches of typing', () => {
    const start = undo(run(open(), rename('later')));
    const inField = (name: string, part: number, extra: Partial<Stamp> = {}) =>
      rename(name, { session: 'field:1', group: `field:1:${part}`, tick: part * 10 + name.length, ...extra });
    const typed = run(start, inField('a', 0), inField('ab', 0), inField('abc', 1));
    expect(steps(typed)).toEqual([start.history.past.length + 2, 0]);
    const reverted = run(typed, inField(start.projectName, 2, { revert: true }));
    expect(steps(reverted)).toEqual(steps(start));
    expect(redo(reverted).projectName).toBe('later');
  });
});

describe('Escape in a field of the panel data', () => {
  it('leaves no step, whatever was typed', () => {
    const start = open();
    const id = start.activeId;
    const inField = (part: Partial<Stamp>) => ({ ...NO_STAMP, session: 'field:1', group: 'field:1:0', ...part });
    const { preset: _, ...power } = createPanelPower({ maxW: 200, weightKg: 8 });
    const preset = { id: 'x', name: 'Panel', power };
    const chosen = run(start, { type: 'cabling/panelPreset', id, preset });
    const panelPower = chosen.cabling.screens[id]!.panelPower;
    const typedWeight = run(chosen, { type: 'cabling/panelPower', id, patch: { weightKg: 7 }, stamp: inField({ tick: 1 }) });
    const reverted = run(typedWeight, {
      type: 'cabling/panelRestore',
      id,
      panelPower,
      stamp: inField({ tick: 2, revert: true }),
    });
    expect(reverted.cabling.screens[id]!.panelPower).toEqual(panelPower);
    expect(steps(reverted)).toEqual(steps(chosen));
  });
});

describe('a changed value of a preset', () => {
  it('takes the source with it in one step', () => {
    const start = open();
    const id = start.activeId;
    const { preset: _, ...power } = createPanelPower({ maxW: 200, source: 'Brochure' });
    const preset = { id: 'x', name: 'Panel', power };
    const chosen = run(start, { type: 'cabling/panelPreset', id, preset });
    const before = chosen.cabling.screens[id]!.panelPower;
    const patch = dropPresetSource(before, { maxW: 300 }, [preset]);
    const changed = run(chosen, { type: 'cabling/panelPower', id, patch });
    expect(changed.cabling.screens[id]!.panelPower).toMatchObject({ preset: '', maxW: 300, source: '' });
    expect(undo(changed).cabling.screens[id]!.panelPower).toEqual(before);
  });
});

describe('what is no step', () => {
  it('leaves the history and what can be redone as they were', () => {
    const grouped = run(placed(), {
      type: 'group/create',
      groupId: 'g1',
      name: 'Group',
      screenIds: placed().patterns.map((p) => p.id),
    });
    const start = undo(run(grouped, rename('later')));
    const same: ProjectAction[] = [
      { type: 'select', id: start.activeId },
      { type: 'canvas/selectItem', itemId: null },
      { type: 'group/toggle', id: 'g1' },
      { type: 'project/saved', key: key(start) },
      rename(start.projectName),
    ];
    for (const action of same) expect(run(start, action).history, action.type).toBe(start.history);
  });

  it('keeps a group folded as it is now', () => {
    const state = placed();
    const grouped = run(state, { type: 'group/create', groupId: 'g1', name: 'Group', screenIds: [state.activeId] });
    const folded = run(grouped, { type: 'group/rename', id: 'g1', name: 'Other' }, { type: 'group/toggle', id: 'g1' });
    const undone = undo(folded);
    expect([undone.screenGroups[0]?.name, undone.screenGroups[0]?.collapsed]).toEqual(['Group', true]);
  });

  it('is cleared by opening or making a project', () => {
    const s = undo(run(open(), rename('a'), rename('b')));
    expect(run(s, { type: 'project/replace', project: createNewProject() }).history).toBe(EMPTY_HISTORY);
  });
});

describe('limits', () => {
  it(`keeps the last ${HISTORY_LIMIT} steps`, () => {
    let s = open();
    for (let i = 0; i <= HISTORY_LIMIT + 4; i++) s = run(s, rename(`n${i}`));
    expect(s.history.past.length).toBe(HISTORY_LIMIT);
    while (s.history.past.length > 0) s = undo(s);
    expect(s.projectName).toBe('n4');
  });

  it('drops the oldest steps when removed pictures take too much room, never the newest', () => {
    // One string for all of them: only its length counts
    const data = 'x'.repeat(HISTORY_PICTURE_LIMIT * 0.4);
    const picture = (id: string) => createPagePicture({ id, fileName: `${id}.png`, width: 1, height: 1, dataUrl: data });
    let s = run(open(), { type: 'pages/add', page: createCustomPage('page') });
    s = run(s, { type: 'pages/addPictures', pageId: 'page', pictures: ['1', '2', '3'].map(picture) });
    for (const pictureId of ['1', '2']) s = run(s, { type: 'pages/removePicture', pageId: 'page', pictureId });
    const before = s.history.past.length;
    s = run(s, { type: 'pages/removePicture', pageId: 'page', pictureId: '3' });
    expect(s.history.past.length).toBeLessThan(before);
    expect(s.history.past.length).toBeGreaterThanOrEqual(1);
    expect(undo(s).customPages[0]?.pictures.map((p) => p.id)).toEqual(['3']);
  });

  it('counts the logos of screens and surfaces that only the history holds', () => {
    // Two different ones, each more than half the room
    const logo = (letter: string) => letter.repeat(HISTORY_PICTURE_LIMIT * 0.6);
    const opened = open();
    const screen = (customLogoUrl: string | undefined): ProjectAction => ({
      type: 'update',
      id: opened.activeId,
      patch: { customLogoUrl },
    });
    const surface = (customLogoUrl: string): ProjectAction => ({
      type: 'surfaces/update',
      id: opened.activeSurfaceId,
      patch: { customLogoUrl },
    });
    let s = run(opened, screen(logo('a')), surface(logo('b')), screen(undefined));
    expect(s.history.past).toHaveLength(3);
    s = run(s, surface(''));
    expect(s.history.past).toHaveLength(1);
    expect(undo(s).surfaces[0]?.customLogoUrl).toHaveLength(HISTORY_PICTURE_LIMIT * 0.6);
  });
});

describe('pictures of the history', () => {
  const picture = createPagePicture({ id: 'pic', fileName: 'pic.png', width: 1, height: 1, dataUrl: 'data:pic' });
  const withPicture = () =>
    run(
      open(),
      { type: 'pages/add', page: createCustomPage('page') },
      { type: 'pages/addPictures', pageId: 'page', pictures: [picture] },
    );

  function session() {
    const data = new Map<string, string>();
    const autosave = createPictureAutosave({
      get: async (id) => data.get(id),
      put: async (id, value) => void data.set(id, value),
      keys: async () => [...data.keys()],
      delete: async (id) => void data.delete(id),
    });
    return { data, autosave, save: (s: ProjectState) => autosave.save(collectPictures(s), () => {}) };
  }

  it('stay stored while an undo can bring them back', async () => {
    const { data, autosave, save } = session();
    const added = withPicture();
    await save(added);
    const removed = run(added, { type: 'pages/removePicture', pageId: 'page', pictureId: 'pic' });
    await save(removed);
    // Nothing the autosave has used is cleaned up while the tab lives
    await autosave.collectGarbage(new Set());
    expect(data.get('pic')).toBe('data:pic');
    await save(undo(removed));
    expect(data.get('pic')).toBe('data:pic');
  });

  it('are stored by the undo when they were removed before the autosave saw them', async () => {
    const { data, save } = session();
    const removed = run(withPicture(), { type: 'pages/remove', id: 'page' });
    await save(removed);
    expect(data.has('pic')).toBe(false);
    await save(undo(removed));
    expect(data.get('pic')).toBe('data:pic');
  });

  it('get their data in every step when it arrives late', () => {
    const late = run(
      open(),
      { type: 'pages/add', page: createCustomPage('page') },
      { type: 'pages/addPictures', pageId: 'page', pictures: [{ ...picture, dataUrl: '' }] },
      { type: 'pages/removePicture', pageId: 'page', pictureId: 'pic' },
      { type: 'pictures/hydrate', pictures: new Map([['pic', 'data:late']]) },
    );
    expect(undo(late).customPages[0]?.pictures[0]?.dataUrl).toBe('data:late');
    expect(redo(undo(late)).customPages[0]?.pictures).toEqual([]);
  });
});

describe('unsaved changes', () => {
  it('stays on past the limit of the history, as the saved content cannot be reached', () => {
    const opened = open();
    let s = opened;
    for (let i = 0; i <= HISTORY_LIMIT; i++) s = run(s, rename(`n${i}`));
    while (s.history.past.length > 0) s = undo(s);
    expect(savedKeyOf(s)).not.toBe(key(s));
  });
});
