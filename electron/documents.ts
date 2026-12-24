/**
 * Which files the page may write to (pure). The page only ever holds an id: the path stays here, together with
 * a hash of what the file held when it was last read or written, so a change made elsewhere is noticed.
 */
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';

export interface DocumentEntry {
  id: string;
  path: string;
  hash: string;
}

/** Every read and write makes an entry; the ones used longest ago are forgotten. */
export const MAX_DOCUMENTS = 200;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isDocumentId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const hashOf = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

function isEntry(value: unknown): value is DocumentEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { id, path, hash } = value as Partial<Record<keyof DocumentEntry, unknown>>;
  return isDocumentId(id) && typeof path === 'string' && isAbsolute(path) && typeof hash === 'string';
}

export function parseDocuments(text: string): DocumentEntry[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isEntry) : [];
  } catch {
    return [];
  }
}

export function createRegistry(initial: readonly DocumentEntry[] = [], max = MAX_DOCUMENTS) {
  const entries = new Map(initial.slice(-max).map((entry) => [entry.id, entry]));
  return {
    get: (id: unknown): DocumentEntry | undefined => (isDocumentId(id) ? entries.get(id) : undefined),
    /** Adds or replaces the entry and counts it as the one used last. */
    put(entry: DocumentEntry): void {
      entries.delete(entry.id);
      entries.set(entry.id, entry);
      for (const id of entries.keys()) {
        if (entries.size <= max) break;
        entries.delete(id);
      }
    },
    list: (): DocumentEntry[] => [...entries.values()],
  };
}

/** The file as it is now: the hash of its content, or why there is none. */
export type DiskState = { hash: string } | 'missing' | 'unreadable';

/**
 * What Save does. `dialog` asks for a place; `changed`, `missing` and `unreadable` put a question first.
 * Only a project file is written over: an opened .json stays as it is.
 */
export type SaveStep = 'write' | 'dialog' | 'changed' | 'missing' | 'unreadable';

export const isWritable = (path: string): boolean => /\.pixelmap$/i.test(path);
export const isOpenable = (path: string): boolean => /\.(pixelmap|json)$/i.test(path);

export function saveStep(entry: DocumentEntry | undefined, saveAs: boolean, disk: DiskState | null): SaveStep {
  if (saveAs || !entry || !isWritable(entry.path) || disk === null) return 'dialog';
  if (typeof disk === 'string') return disk;
  return disk.hash === entry.hash ? 'write' : 'changed';
}
