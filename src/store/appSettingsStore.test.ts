import { describe, expect, it, vi } from 'vitest';
import { createDefaultSettings } from '../lib/appSettings';
import { createDefaultPattern } from '../lib/defaults';
import { EMPTY_HISTORY } from '../lib/history';
import { createNewProject } from '../lib/newProject';
import { hasSaveFailure } from '../lib/saveFailures';
import { SETTINGS_KEY, createSettingsStore } from './appSettingsStore';
import { projectReducer, type ProjectState } from './projectReducer';

const LOGO = 'data:image/png;base64,AAAA';
const BIG_LOGO = `data:image/png;base64,${'A'.repeat(4000)}`;

/** A storage that holds at most `limit` characters. */
function memory(limit = Infinity) {
  let text: string | null = null;
  return {
    getItem: (key: string) => (key === SETTINGS_KEY ? text : null),
    setItem: (_key: string, value: string) => {
      if (value.length > limit) throw new Error('QuotaExceededError');
      text = value;
    },
    text: () => text,
    set: (value: string) => {
      text = value;
    },
  };
}

describe('the settings store', () => {
  it('starts with the defaults and stores a change with its version', () => {
    const storage = memory();
    const store = createSettingsStore(() => storage);
    expect(store.getState()).toEqual({ ...createDefaultSettings(), logoUnsaved: false });
    store.update({ scroll: 'zoom', screen: { cols: 4 } });
    expect(JSON.parse(storage.text()!)).toMatchObject({ version: 1, scroll: 'zoom', screen: { cols: 4, rows: 10 } });
    expect(createSettingsStore(() => storage).getState().screen.cols).toBe(4);
  });

  it('changes one value of the cabling defaults and keeps the others', () => {
    const storage = memory();
    const store = createSettingsStore(() => storage);
    store.update({ cabling: { backup: true, supply: { voltage: 120 } } });
    store.update({ cabling: { supply: { breakerA: 20 } } });
    expect(createSettingsStore(() => storage).getState().cabling).toMatchObject({
      backup: true,
      supply: { voltage: 120, breakerA: 20, cableA: 20 },
    });
  });

  it('tells its listeners and gives the same object until something changes', () => {
    const storage = memory();
    const store = createSettingsStore(() => storage);
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    const before = store.getState();
    expect(store.getState()).toBe(before);
    store.update({ snapping: false });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.getState()).not.toBe(before);
    stop();
    store.update({ snapping: true });
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('falls back silently on broken data and writes good data over it', () => {
    const storage = memory();
    storage.set('{ not json');
    const store = createSettingsStore(() => storage);
    expect(store.getState().scroll).toBe('auto');
    store.update({ scroll: 'pan' });
    expect(JSON.parse(storage.text()!).scroll).toBe('pan');
  });

  it('keeps working when the storage is blocked', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    const store = createSettingsStore(() => ({ getItem: blocked, setItem: blocked }));
    store.update({ scroll: 'pan' });
    store.update({ snapping: false });
    expect(store.getState()).toMatchObject({ scroll: 'pan', snapping: false, logoUnsaved: false });
  });

  it('says for the Settings window when a change was not stored, until one is', () => {
    const storage = memory(2000);
    let full = true;
    const store = createSettingsStore(() => ({
      getItem: storage.getItem,
      setItem: (key: string, value: string) => {
        if (full) throw new Error('QuotaExceededError');
        storage.setItem(key, value);
      },
    }));
    store.update({ cabling: { supply: { voltage: 120 } } });
    expect(hasSaveFailure()).toBe(true);
    full = false;
    store.update({ cabling: { backup: true } });
    expect(hasSaveFailure()).toBe(false);
    // A logo that does not fit is said at the logo: the other settings are stored
    store.update({ screen: { customLogoUrl: BIG_LOGO, customLogoName: 'big.png' } });
    expect([store.getState().logoUnsaved, hasSaveFailure()]).toEqual([true, false]);
  });

  it('keeps working when there is no storage', () => {
    const store = createSettingsStore(() => undefined);
    store.update({ pngName: '{name}' });
    expect(store.getState().pngName).toBe('{name}');
  });

  it('puts a change on top of what another window stored meanwhile', () => {
    const storage = memory();
    const first = createSettingsStore(() => storage);
    const second = createSettingsStore(() => storage);
    first.getState();
    second.getState();
    first.update({ scroll: 'pan', screen: { cols: 2 } });
    // The second one still holds the values it read at the start
    second.update({ snapping: false, screen: { rows: 3 } });
    expect(JSON.parse(storage.text()!)).toMatchObject({ scroll: 'pan', snapping: false, screen: { cols: 2, rows: 3 } });
  });

  it('takes over what another window has written', () => {
    const storage = memory();
    const first = createSettingsStore(() => storage);
    const second = createSettingsStore(() => storage);
    expect(second.getState().scroll).toBe('auto');
    first.update({ scroll: 'zoom' });
    second.reload();
    expect(second.getState().scroll).toBe('zoom');
  });

  it('stores the other settings when the logo does not fit, and keeps the logo for the session', () => {
    const storage = memory(2000);
    const store = createSettingsStore(() => storage);
    store.update({ screen: { customLogoUrl: LOGO, customLogoName: 'a.png' } });
    store.update({ screen: { customLogoUrl: BIG_LOGO, customLogoName: 'big.png' } });
    expect(store.getState()).toMatchObject({ logoUnsaved: true, screen: { customLogoUrl: BIG_LOGO } });
    // The logo that was stored before stays
    expect(JSON.parse(storage.text()!).screen.customLogoUrl).toBe(LOGO);
    store.update({ scroll: 'pan' });
    expect(JSON.parse(storage.text()!).scroll).toBe('pan');
    expect(store.getState().screen.customLogoUrl).toBe(BIG_LOGO);
    store.update({ screen: { customLogoUrl: undefined } });
    expect(store.getState().logoUnsaved).toBe(false);
    expect(JSON.parse(storage.text()!).screen).not.toHaveProperty('customLogoUrl');
    expect(store.getState().screen).not.toHaveProperty('customLogoName');
  });
});

/** The default logo goes into a screen as its own copy, so settings and project never share or lose it. */
describe('the default logo and the project', () => {
  /** An open new project. */
  const open = (): ProjectState => {
    const project = createNewProject();
    const empty: ProjectState = {
      projectName: '',
      patterns: [],
      screenGroups: [],
      screenOrder: [],
      activeId: '',
      canvases: [],
      activeCanvasId: '',
      selectedItemIds: [],
      surfaces: project.surfaces,
      activeSurfaceId: project.activeSurfaceId,
      outputMaps: [],
      activeOutputMapId: '',
      selectedSliceIds: [],
      cabling: project.cabling,
      cover: project.cover,
      customPages: [],
      lastDeletion: null,
      deletionCount: 0,
      history: EMPTY_HISTORY,
      savedKey: null,
    };
    return projectReducer(empty, { type: 'project/replace', project });
  };

  it('stays with the screen when the setting changes, and goes and comes with its undo step', () => {
    const storage = memory();
    const store = createSettingsStore(() => storage);
    store.update({ screen: { customLogoUrl: LOGO } });
    const start = open();
    const added = projectReducer(start, {
      type: 'add',
      pattern: createDefaultPattern(store.getState().screen),
      autoName: true,
    });
    expect(added.patterns.at(-1)!.customLogoUrl).toBe(LOGO);
    expect(added.history.past).toHaveLength(1);

    store.update({ screen: { customLogoUrl: undefined } });
    expect(added.patterns.at(-1)!.customLogoUrl).toBe(LOGO);

    const undone = projectReducer(added, { type: 'history/undo' });
    expect(undone.patterns).toHaveLength(start.patterns.length);
    const redone = projectReducer(undone, { type: 'history/redo' });
    expect(redone.patterns.at(-1)!.customLogoUrl).toBe(LOGO);
  });

  it('gives a new project its values, which then count as saved and not as changes', () => {
    const project = createNewProject({}, { cols: 5, customLogoUrl: LOGO });
    expect(project.patterns[0]).toMatchObject({ cols: 5, customLogoUrl: LOGO, screenName: 'CENTER' });
    const state = projectReducer(open(), { type: 'project/replace', project });
    expect(state.history.past).toHaveLength(0);
    expect(state.savedKey).not.toBeNull();
  });
});
