import { describe, expect, it } from 'vitest';
import { createPictureAutosave } from './pictureAutosave';
import type { PictureStorage } from './pictureStorage';

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const log: string[] = [];
  const state = { full: false };
  const storage: PictureStorage = {
    get: async (id) => data.get(id),
    put: async (id, value) => {
      if (state.full) throw new Error('full');
      log.push(`put ${id}`);
      data.set(id, value);
    },
    keys: async () => [...data.keys()],
    delete: async (id) => {
      data.delete(id);
    },
  };
  return { storage, data, log, state };
}

const pictures = (...ids: string[]) => new Map(ids.map((id) => [id, `data-${id}`]));

describe('picture autosave', () => {
  it('writes the pictures before the project, and each only once', async () => {
    const { storage, log } = fakeStorage();
    const autosave = createPictureAutosave(storage);
    await autosave.save(pictures('a'), () => log.push('project'));
    await autosave.save(pictures('a'), () => log.push('project'));
    await autosave.save(pictures('a', 'b'), () => log.push('project'));
    expect(log).toEqual(['put a', 'project', 'project', 'put b', 'project']);
  });

  it('keeps saving the project when the pictures cannot be stored, and says so', async () => {
    const { storage, log, state } = fakeStorage();
    const failures: boolean[] = [];
    const autosave = createPictureAutosave(storage, (failed) => failures.push(failed));
    state.full = true;
    await autosave.save(pictures('a'), () => log.push('project'));
    await autosave.save(pictures('a'), () => log.push('project'));
    state.full = false;
    await autosave.save(pictures('a', 'b'), () => log.push('project'));
    expect(failures).toEqual([true, true, false]);
    expect(log).toEqual(['project', 'project', 'put a', 'put b', 'project']);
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
