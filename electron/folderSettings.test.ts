import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createFolderSettings, parseFolders } from './folderSettings.ts';

const SHOWS = resolve('shows');
const GRIDS = resolve('grids');
const LAST = resolve('last');
const DOCUMENTS = resolve('documents');
const NONE = { project: null, export: null };

function folders(
  initial = NONE as { project: string | null; export: string | null },
  there: string[] = [SHOWS, GRIDS, LAST, DOCUMENTS],
) {
  const save = vi.fn();
  const settings = createFolderSettings(initial, {
    save,
    isDirectory: async (path) => there.includes(path),
    fallbacks: () => [LAST, DOCUMENTS],
  });
  const ask = async (request: unknown, chosen: string | null = null) => {
    const { gone, ...state } = await settings.request(request, async () => chosen);
    expect(gone).toEqual([]);
    return state;
  };
  return { settings, save, ask };
}

describe('parseFolders', () => {
  it('takes absolute paths and nothing else', () => {
    expect(parseFolders(JSON.stringify({ project: SHOWS, export: 'relative' }))).toEqual({ project: SHOWS, export: null });
    for (const text of ['', 'null', '7', '{', '{"project": 1}']) expect(parseFolders(text)).toEqual(NONE);
  });
});

describe('the folders of the settings', () => {
  it('start the dialogs of their kind while they are there', async () => {
    const { settings } = folders({ project: SHOWS, export: GRIDS }, [SHOWS, LAST]);
    expect(await settings.start('project')).toBe(SHOWS);
    // Gone, as a drive that was pulled
    expect(await settings.start('export')).toBe(LAST);
    expect(await folders().settings.start('project')).toBe(LAST);
  });

  it('pass on to Documents when the folder used last is gone too, and to nothing without it', async () => {
    const before = { project: SHOWS, export: null };
    expect(await folders(before, [DOCUMENTS]).settings.start('project')).toBe(DOCUMENTS);
    expect(await folders(before, []).settings.start('export')).toBe('');
  });

  it('are named as gone when they cannot be reached', async () => {
    const before = { project: SHOWS, export: GRIDS };
    const { settings } = folders(before, [GRIDS]);
    expect(await settings.request({ action: 'get' }, async () => null)).toEqual({ ...before, gone: ['project'] });
  });

  it('do not wait for drives that do not answer, however many', async () => {
    vi.useFakeTimers();
    const settings = createFolderSettings(
      { project: SHOWS, export: null },
      {
        save: () => {},
        isDirectory: (path) => (path === DOCUMENTS ? Promise.resolve(true) : new Promise<boolean>(() => {})),
        fallbacks: () => [LAST, DOCUMENTS],
      },
    );
    const start = settings.start('project');
    const answer = settings.request({ action: 'get' }, async () => null);
    await vi.advanceTimersByTimeAsync(1500);
    expect(await start).toBe(DOCUMENTS);
    expect((await answer).gone).toEqual(['project']);
    vi.useRealTimers();
  });

  it('take what was chosen, and keep what was there when the choice is cancelled', async () => {
    const { ask, save } = folders();
    expect(await ask({ action: 'choose', kind: 'export' }, GRIDS)).toEqual({ project: null, export: GRIDS });
    expect(await ask({ action: 'choose', kind: 'export' })).toEqual({ project: null, export: GRIDS });
    expect(save).toHaveBeenCalledTimes(1);
    expect(await ask({ action: 'clear', kind: 'export' })).toEqual(NONE);
  });

  it('come back after a reset, once', async () => {
    const before = { project: SHOWS, export: GRIDS };
    const { ask } = folders(before);
    expect(await ask({ action: 'reset' })).toEqual(NONE);
    expect(await ask({ action: 'restore' })).toEqual(before);
    await ask({ action: 'clear', kind: 'project' });
    expect(await ask({ action: 'restore' })).toEqual({ project: null, export: GRIDS });
  });

  it('come back after two resets sent one right after the other', async () => {
    const before = { project: SHOWS, export: GRIDS };
    const { ask } = folders(before);
    await Promise.all([ask({ action: 'reset' }), ask({ action: 'reset' })]);
    expect(await ask({ action: 'restore' })).toEqual(before);
  });

  it('change nothing for a request that is none', async () => {
    const before = { project: SHOWS, export: null };
    const { ask, save } = folders(before);
    for (const request of [null, 'reset', {}, { action: 'choose', kind: 'gone' }, { action: 'set', kind: 'project' }]) {
      expect(await ask(request, GRIDS)).toEqual(before);
    }
    expect(save).not.toHaveBeenCalled();
  });
});
