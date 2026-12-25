/**
 * The autosave of a project with pictures: the pictures go into their storage first, then the JSON that refers
 * to them. The JSON does not wait long for a slow storage; the pictures are then stored in the background and
 * tried again after a failure. A picture is written once: typing and moving screens never write it again.
 */
import type { PictureStorage } from './pictureStorage';

export interface PictureAutosave {
  /** Stores the pictures that are not stored yet and calls `writeProject`, after `waitMs` at the latest. */
  save: (pictures: ReadonlyMap<string, string>, writeProject: () => void) => Promise<void>;
  /** Resolves once the storage has nothing left to write. */
  settled: () => Promise<void>;
  /** Reads the pictures of the given ids; the ones that cannot be read are left out. */
  load: (ids: Iterable<string>) => Promise<Map<string, string>>;
  /** Deletes every stored picture that is not in `referenced` and was not used by this autosave. */
  collectGarbage: (referenced: ReadonlySet<string>) => Promise<void>;
}

export interface PictureAutosaveOptions {
  /** Gets true while a picture of the saved project is not in the storage, false once all of them are. */
  onStatus?: (unstored: boolean) => void;
  /** Nothing is written before this resolves. */
  ready?: Promise<void>;
  /** The longest the project waits for its pictures. */
  waitMs?: number;
  /** Pause before a failed picture is tried again; it doubles up to `maxRetryMs`. */
  retryMs?: number;
  maxRetryMs?: number;
}

export function createPictureAutosave(
  storage: PictureStorage,
  { onStatus = () => {}, ready = Promise.resolve(), waitMs = 1000, retryMs = 5000, maxRetryMs = 60_000 }: PictureAutosaveOptions = {},
): PictureAutosave {
  const stored = new Map<string, string>();
  const failed = new Map<string, string>();
  /** Stored ids that left the project and came back (undo): the storage is asked whether they are still there. */
  const toCheck = new Set<string>();
  let wanted: ReadonlyMap<string, string> = new Map();
  let running: Promise<void> | null = null;
  /** A save gave up waiting and the storage has not caught up since: no further save waits. */
  let stalled = false;
  let failedAt = 0;
  let delay = retryMs;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let latest = 0;

  const unstored = () => [...wanted].filter(([id, data]) => data !== '' && stored.get(id) !== data);
  const report = () => onStatus(unstored().length > 0);

  const check = async () => {
    if (toCheck.size === 0) return;
    const ids = [...toCheck];
    toCheck.clear();
    let keys: Set<string>;
    try {
      keys = new Set(await storage.keys());
    } catch {
      keys = new Set();
    }
    for (const id of ids) if (!keys.has(id)) stored.delete(id);
  };

  const drain = async () => {
    await ready;
    await check();
    const tried = new Set<string>();
    for (;;) {
      const next = unstored().find(([id]) => !tried.has(id));
      if (!next) return;
      const [id, data] = next;
      tried.add(id);
      try {
        await storage.put(id, data);
        stored.set(id, data);
        failed.delete(id);
      } catch {
        failed.set(id, data);
        failedAt = Date.now();
      }
    }
  };

  const write = (): Promise<void> => {
    if (retry !== null) clearTimeout(retry);
    retry = null;
    running ??= drain().then(() => {
      running = null;
      stalled = false;
      if (unstored().length === 0) delay = retryMs;
      else {
        retry = setTimeout(() => void write(), delay);
        delay = Math.min(delay * 2, maxRetryMs);
      }
      report();
    });
    return running;
  };

  return {
    save(pictures, writeProject) {
      const mine = ++latest;
      for (const id of pictures.keys()) if (!wanted.has(id) && stored.has(id)) toCheck.add(id);
      wanted = new Map(pictures);
      const missing = unstored();
      // Nothing to write, or only what has just failed: the retry timer takes care of that
      const paused =
        running === null &&
        Date.now() - failedAt < retryMs &&
        missing.every(([id, data]) => failed.get(id) === data);
      if (toCheck.size === 0 && (missing.length === 0 || paused)) {
        report();
        writeProject();
        return Promise.resolve();
      }
      const writing = write();
      if (stalled) {
        report();
        writeProject();
        return writing;
      }
      let timer: ReturnType<typeof setTimeout>;
      const timeout = new Promise<void>((resolve) => {
        timer = setTimeout(() => {
          stalled = true;
          resolve();
        }, waitMs);
      });
      return Promise.race([writing, timeout]).then(() => {
        clearTimeout(timer);
        report();
        // A newer save writes a newer project
        if (mine === latest) writeProject();
      });
    },
    settled: () => running ?? Promise.resolve(),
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
    async collectGarbage(referenced) {
      try {
        for (const id of await storage.keys()) {
          if (!referenced.has(id) && !stored.has(id) && !wanted.has(id)) await storage.delete(id);
        }
      } catch {
        // Leftovers only take room; the next start tries again
      }
    },
  };
}

/** Keeps the former name of the app: tabs of both versions must share the lock of the same database. */
const TAB_LOCK = 'pixelmap-studio:pictures';

/**
 * Every tab of the app holds a shared lock as long as it lives, taken before it writes its first picture:
 * another tab may hold pictures, in its project or its undo record, that the autosave does not refer to.
 * `clean` runs only when no other tab holds the lock. Resolves once this tab holds it.
 */
export async function joinPictureTabs(
  locks: Pick<LockManager, 'request'> | undefined,
  clean: (() => Promise<void>) | null,
): Promise<void> {
  // Without the Web Locks API nothing is ever deleted
  if (!locks) return;
  try {
    if (clean) {
      await locks.request(TAB_LOCK, { ifAvailable: true }, async (lock) => {
        if (lock) await clean();
      });
    }
    await new Promise<void>((granted, refused) => {
      locks
        .request(TAB_LOCK, { mode: 'shared' }, () => {
          granted();
          return new Promise<never>(() => {});
        })
        .catch(refused);
    });
  } catch {
    // A refused lock only means that this tab is not protected, and cleans nothing
  }
}
