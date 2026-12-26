/**
 * Which files the page may write to (pure). The page only ever holds an id: the path stays here. The hash of the
 * content the page works on stays with the page (see DocumentRef), so it cannot run ahead of its project.
 */
import { createHash } from 'node:crypto';
import { isAbsolute } from 'node:path';

export interface DocumentEntry {
  id: string;
  path: string;
}

/** Every read and write makes an entry; the ones used longest ago are forgotten. */
export const MAX_DOCUMENTS = 200;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const isDocumentId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

export const hashOf = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

function isEntry(value: unknown): value is DocumentEntry {
  if (typeof value !== 'object' || value === null) return false;
  const { id, path } = value as Partial<Record<keyof DocumentEntry, unknown>>;
  return isDocumentId(id) && typeof path === 'string' && isAbsolute(path);
}

export function parseDocuments(text: string): DocumentEntry[] {
  try {
    const value: unknown = JSON.parse(text);
    return Array.isArray(value) ? value.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/**
 * The file the project on screen belongs to, as current-document.json holds it: its id, or null for a project
 * without one. Undefined where nothing was noted yet.
 */
export function parseBound(text: string): { id: string | null } | undefined {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value !== 'object' || value === null) return undefined;
    const { id } = value as { id?: unknown };
    return id === null || isDocumentId(id) ? { id } : undefined;
  } catch {
    return undefined;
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

/** What the window of macOS shows of the project: the dot in its close button and its file, '' for none. */
export function frameState(
  registry: ReturnType<typeof createRegistry>,
  unsaved: unknown,
  id: unknown,
): { edited: boolean; path: string } {
  return { edited: unsaved === true, path: registry.get(id)?.path ?? '' };
}

// The steps of Save are the browser's too
export {
  isOpenable,
  isProjectFile,
  isWritable,
  OPENABLE_EXTENSIONS,
  saveStep,
  type DiskState,
  type SaveStep,
} from '../src/lib/saveStep.ts';
