/**
 * The autosave of a project with pictures: the pictures go into their storage first, then the JSON that refers
 * to them. A picture is written once; typing and moving screens never write it again.
 */
import type { PictureStorage } from './pictureStorage';

export interface PictureAutosave {
  /**
   * Stores the pictures that are not stored yet, then calls `writeProject`. Saves run one after another, and
   * one that was overtaken by a newer one is left out.
   */
  save: (pictures: ReadonlyMap<string, string>, writeProject: () => void) => Promise<void>;
  /** Reads the pictures of the given ids; the ones that cannot be read are left out. */
  load: (ids: Iterable<string>) => Promise<Map<string, string>>;
  /** Deletes every stored picture that is not in `referenced` and was not used by this autosave. */
  collectGarbage: (referenced: ReadonlySet<string>) => Promise<void>;
}

/** `onFailure` gets true while a picture of the saved project is not in the storage. */
export function createPictureAutosave(
  storage: PictureStorage,
  onFailure: (failed: boolean) => void = () => {},
): PictureAutosave {
  const stored = new Map<string, string>();
  const failed = new Map<string, string>();
  let queue: Promise<void> = Promise.resolve();
  let latest = 0;

  const write = async (pictures: ReadonlyMap<string, string>) => {
    const fresh = [...pictures].filter(([id, data]) => data !== '' && stored.get(id) !== data);
    // A failed picture is tried again only when there is something else to write, not on every edit
    if (fresh.every(([id, data]) => failed.get(id) === data)) return;
    for (const [id, data] of fresh) {
      try {
        await storage.put(id, data);
        stored.set(id, data);
        failed.delete(id);
      } catch {
        failed.set(id, data);
      }
    }
  };

  return {
    save(pictures, writeProject) {
      const mine = ++latest;
      queue = queue.then(async () => {
        if (mine !== latest) return;
        await write(pictures);
        onFailure([...pictures].some(([id, data]) => failed.get(id) === data));
        if (mine === latest) writeProject();
      });
      return queue;
    },
    async load(ids) {
      const found = new Map<string, string>();
      await Promise.all(
        [...ids].map(async (id) => {
          try {
            const data = await storage.get(id);
            if (data === undefined) return;
            found.set(id, data);
            stored.set(id, data);
          } catch {
            // Shown as missing
          }
        }),
      );
      return found;
    },
    collectGarbage(referenced) {
      // In the queue: a picture added meanwhile is stored after the clean up, never removed by it
      queue = queue.then(async () => {
        try {
          for (const id of await storage.keys()) {
            if (!referenced.has(id) && !stored.has(id)) await storage.delete(id);
          }
        } catch {
          // Leftovers only take room; the next start tries again
        }
      });
      return queue;
    },
  };
}

const TAB_LOCK = 'pixelmap-studio:pictures';

/**
 * Runs `clean` only when no other tab of the app is open: another tab may hold pictures, in its project or its
 * undo record, that the autosave does not refer to. Every tab then holds a shared lock for as long as it lives.
 */
export async function whenOnlyTab(clean: () => Promise<void>): Promise<void> {
  // Without the Web Locks API nothing is ever deleted
  if (typeof navigator === 'undefined' || !navigator.locks) return;
  await navigator.locks.request(TAB_LOCK, { ifAvailable: true }, async (lock) => {
    if (lock) await clean();
  });
  void navigator.locks.request(TAB_LOCK, { mode: 'shared' }, () => new Promise<never>(() => {}));
}
