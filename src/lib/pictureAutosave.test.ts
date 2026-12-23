import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPictureAutosave, joinPictureTabs } from './pictureAutosave';
import type { PictureStorage } from './pictureStorage';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const log: string[] = [];
  const state = { fail: false, hang: false };
  /** Writes that wait until the storage recovers. */
  const hanging: Array<() => void> = [];
  const storage: PictureStorage = {
    get: async (id) => data.get(id),
    put: async (id, value) => {
      if (state.hang) await new Promise<void>((resolve) => hanging.push(resolve));
      if (state.fail) throw new Error('full');
      log.push(`put ${id}`);
      data.set(id, value);
    },
    keys: async () => [...data.keys()],
    delete: async (id) => {
      data.delete(id);
    },
  };
  const recover = () => {
    state.hang = false;
    state.fail = false;
    hanging.splice(0).forEach((resolve) => resolve());
  };
  return { storage, data, log, state, recover };
}

const pictures = (...ids: string[]) => new Map(ids.map((id) => [id, `data-${id}`]));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const fake = fakeStorage();
  const status: boolean[] = [];
  const autosave = createPictureAutosave(fake.storage, { onStatus: (unstored) => status.push(unstored) });
  const save = (...ids: string[]) => autosave.save(pictures(...ids), () => fake.log.push('project'));
  return { ...fake, status, autosave, save };
}

describe('picture autosave', () => {
  it('writes the pictures before the project, and each only once', async () => {
    const { save, log } = setup();
    await save('a');
    await save('a');
    await save('a', 'b');
    expect(log).toEqual(['put a', 'project', 'project', 'put b', 'project']);
  });

  it('writes the project after a second when the storage hangs, and the pictures once it answers', async () => {
    const { save, log, state, status, recover } = setup();
    state.hang = true;
    void save('a', 'b');
    await vi.advanceTimersByTimeAsync(999);
    expect(log).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(['project']);
    expect(status.at(-1)).toBe(true);
    // Later edits do not wait at all
    void save('a', 'b');
    expect(log).toEqual(['project', 'project']);
    recover();
    await vi.advanceTimersByTimeAsync(0);
    expect(log).toEqual(['project', 'project', 'put a', 'put b']);
    expect(status.at(-1)).toBe(false);
  });

  it('tries a failed picture again, after a pause, and clears the warning', async () => {
    const { save, log, state, status } = setup();
    state.fail = true;
    await save('a');
    await save('a');
    expect(status).toEqual([true, true, true]);
    state.fail = false;
    await vi.advanceTimersByTimeAsync(5000);
    expect(log).toEqual(['project', 'project', 'put a']);
    expect(status.at(-1)).toBe(false);
  });

  it('retries on the next save once the pause is over', async () => {
    const { save, log, state } = setup();
    state.fail = true;
    await save('a');
    state.fail = false;
    vi.setSystemTime(Date.now() + 5000);
    await save('a');
    expect(log).toEqual(['project', 'put a', 'project']);
  });

  it('writes a picture again that came back and is no longer stored', async () => {
    const { save, data, log } = setup();
    await save('a');
    await save();
    data.clear();
    await save('a');
    expect(data.get('a')).toBe('data-a');
    expect(log.filter((l) => l === 'put a')).toHaveLength(2);
  });

  it('reads what is there and deletes only what nothing refers to', async () => {
    const { storage, data } = fakeStorage({ a: '1', b: '2', c: '3' });
    const autosave = createPictureAutosave(storage);
    expect(await autosave.load(['a', 'x'])).toEqual(new Map([['a', '1']]));
    await autosave.save(pictures('n'), () => {});
    await autosave.collectGarbage(new Set(['b']));
    // a was used by this tab, b is referenced, n was added by it
    expect([...data.keys()]).toEqual(['a', 'b', 'n']);
  });
});

/** The part of the Web Locks API the app uses: shared and exclusive locks of one name. */
function fakeLocks() {
  let shared = 0;
  let exclusive = false;
  const waiting: Array<() => void> = [];
  const request = async (
    _name: string,
    options: LockOptions,
    callback: (lock: object | null) => unknown,
  ): Promise<unknown> => {
    if (options.mode === 'shared') {
      if (exclusive) await new Promise<void>((resolve) => waiting.push(resolve));
      shared++;
      return callback({});
    }
    if (shared > 0 || exclusive) return callback(null);
    exclusive = true;
    try {
      return await callback({});
    } finally {
      exclusive = false;
      waiting.splice(0).forEach((resolve) => resolve());
    }
  };
  return { request: request as LockManager['request'] };
}

describe('two tabs', () => {
  it('lets no tab clean up while another is open, also one that started without a saved project', async () => {
    const locks = fakeLocks();
    const { storage, data } = fakeStorage();
    // The first run: nothing to clean, but the tab still takes its lock
    const first = createPictureAutosave(storage, { ready: joinPictureTabs(locks, null) });
    await first.save(pictures('a'), () => {});
    const second = createPictureAutosave(storage);
    await joinPictureTabs(locks, () => second.collectGarbage(new Set()));
    expect([...data.keys()]).toEqual(['a']);
  });

  it('cleans up in the only tab, and writes of others wait for it', async () => {
    const locks = fakeLocks();
    const { storage, data, log } = fakeStorage({ old: '1' });
    let finish = () => {};
    const cleaning = createPictureAutosave(storage);
    void joinPictureTabs(locks, async () => {
      await new Promise<void>((resolve) => (finish = resolve));
      await cleaning.collectGarbage(new Set());
    });
    const other = createPictureAutosave(storage, { ready: joinPictureTabs(locks, null), waitMs: 10_000 });
    const saved = other.save(pictures('a'), () => log.push('project'));
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual([]);
    finish();
    await saved;
    expect([...data.keys()]).toEqual(['a']);
  });
});
