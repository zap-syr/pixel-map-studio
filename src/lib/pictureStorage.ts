/** Picture data of the autosave in IndexedDB: localStorage is too small for it. */

export interface PictureStorage {
  get: (id: string) => Promise<string | undefined>;
  put: (id: string, dataUrl: string) => Promise<void>;
  keys: () => Promise<string[]>;
  delete: (id: string) => Promise<void>;
}

/** The former name of the app, kept on purpose: the saved pictures are in this database. */
const DB_NAME = 'pixelmap-studio';
const STORE = 'pictures';
/** A blocked or broken database may never answer. */
const TIMEOUT_MS = 8000;
/** Reading waits longer: a picture given up on is missing until the next start. */
const READ_TIMEOUT_MS = 30_000;

function withTimeout<T>(promise: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('IndexedDB did not answer')), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export function createIndexedDbPictureStorage(): PictureStorage {
  let opened: Promise<IDBDatabase> | null = null;

  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      // Reading `indexedDB` can throw, and it is missing in some private windows: both end in a rejection
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => {
        // A newer version of the app in another tab must not stay blocked
        request.result.onversionchange = () => {
          request.result.close();
          opened = null;
        };
        resolve(request.result);
      };
      request.onerror = () => reject(request.error ?? new Error('IndexedDB is not available'));
    }).catch((error: unknown) => {
      opened = null;
      throw error;
    }));

  /** One request in a transaction of its own; a write counts once the transaction is committed. */
  const run = async <T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = make(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error('The picture could not be stored'));
    });
  };

  return {
    get: (id) =>
      withTimeout(run('readonly', (store) => store.get(id)), READ_TIMEOUT_MS).then((value) =>
        typeof value === 'string' ? value : undefined,
      ),
    put: (id, dataUrl) => withTimeout(run('readwrite', (store) => store.put(dataUrl, id))).then(() => {}),
    keys: () => withTimeout(run('readonly', (store) => store.getAllKeys())).then((keys) => keys.map(String)),
    delete: (id) => withTimeout(run('readwrite', (store) => store.delete(id))).then(() => {}),
  };
}
