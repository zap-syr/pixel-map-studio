/**
 * The project and export folders of the settings (pure). They are kept here, not in the page: the page never names
 * a path, it asks for a folder to be chosen and is told what was.
 */
import { isAbsolute } from 'node:path';
import { within } from '../src/lib/within.ts';
import type { FolderKind, Folders, FoldersState } from '../src/types/desktop.ts';

/** A folder on a drive that does not answer must not hold up the dialog. */
const LOOK_MS = 1500;
const KINDS: readonly FolderKind[] = ['project', 'export'];

export interface FolderIo {
  save: (folders: Folders) => void;
  isDirectory: (path: string) => Promise<boolean>;
  /** Where a dialog starts without a folder of the settings that is there, the best first. */
  fallbacks: () => string[];
}

const isKind = (value: unknown): value is FolderKind => value === 'project' || value === 'export';

const readPath = (value: unknown): string | null => (typeof value === 'string' && isAbsolute(value) ? value : null);

/** The stored file; anything that does not fit is no folder. */
export function parseFolders(text: string): Folders {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }
  const stored = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return { project: readPath(stored.project), export: readPath(stored.export) };
}

export function createFolderSettings(initial: Folders, io: FolderIo) {
  let folders = initial;
  /** What the last reset took away. */
  let forgotten: Folders | null = null;

  const set = (next: Folders): Folders => {
    folders = next;
    io.save(next);
    return next;
  };

  const isThere = (path: string) => within(io.isDirectory(path), LOOK_MS);

  /** The first that is there of the folder of the settings and the fallbacks; '' leaves the dialog where it would be. */
  const start = async (kind: FolderKind): Promise<string> => {
    const own = folders[kind];
    // Looked at together, so that several silent drives cost the time limit once
    const looks = [...(own ? [own] : []), ...io.fallbacks()].map((path) => ({ path, there: isThere(path) }));
    for (const { path, there } of looks) if (await there) return path;
    return '';
  };

  const change = async (request: unknown, choose: (start: string) => Promise<string | null>): Promise<void> => {
    const { action, kind } = (typeof request === 'object' && request !== null ? request : {}) as Record<string, unknown>;
    if (action === 'choose' && isKind(kind)) {
      const path = readPath(await choose(await start(kind)));
      if (path !== null) set({ ...folders, [kind]: path });
    } else if (action === 'clear' && isKind(kind)) {
      set({ ...folders, [kind]: null });
    } else if (action === 'reset') {
      // A second reset, sent before the first was answered, takes nothing and must not forget what that one took
      if (folders.project !== null || folders.export !== null) forgotten = folders;
      set({ project: null, export: null });
    } else if (action === 'restore' && forgotten) {
      set(forgotten);
      forgotten = null;
    }
  };

  const state = async (): Promise<FoldersState> => {
    const looked = folders;
    const gone = await Promise.all(
      KINDS.map(async (kind) => {
        const path = looked[kind];
        return path !== null && !(await isThere(path));
      }),
    );
    // The folders as they are now: an answer that waited for a silent drive must not bring back older ones
    return { ...folders, gone: KINDS.filter((kind, i) => gone[i] && folders[kind] === looked[kind]) };
  };

  return {
    /** Where the dialogs of this kind start. */
    start,
    /** A request of the page; `choose` shows the dialog that asks for a folder. */
    async request(request: unknown, choose: (start: string) => Promise<string | null>): Promise<FoldersState> {
      await change(request, choose);
      return state();
    },
  };
}

export type FolderSettings = ReturnType<typeof createFolderSettings>;
