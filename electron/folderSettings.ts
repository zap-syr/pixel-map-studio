/**
 * The project and export folders of the settings (pure). They are kept here, not in the page: the page never names
 * a path, it asks for a folder to be chosen and is told what was.
 */
import { isAbsolute } from 'node:path';
import { within } from '../src/lib/within.ts';
import type { FolderKind, Folders } from '../src/types/desktop.ts';

/** A folder on a drive that does not answer must not hold up the dialog. */
const LOOK_MS = 1500;

export interface FolderIo {
  save: (folders: Folders) => void;
  isDirectory: (path: string) => Promise<boolean>;
  /** Where a dialog starts without a folder of the settings: the one used last. */
  fallback: () => string;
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

  return {
    /** Where the dialogs of this kind start: the folder of the settings while it is there. */
    async start(kind: FolderKind): Promise<string> {
      const path = folders[kind];
      return path && (await within(io.isDirectory(path), LOOK_MS)) ? path : io.fallback();
    },
    /** A request of the page; `choose` shows the dialog that asks for a folder. */
    async request(request: unknown, choose: (start: string) => Promise<string | null>): Promise<Folders> {
      const { action, kind } = (typeof request === 'object' && request !== null ? request : {}) as Record<string, unknown>;
      if (action === 'choose' && isKind(kind)) {
        const path = readPath(await choose(await this.start(kind)));
        return path === null ? folders : set({ ...folders, [kind]: path });
      }
      if (action === 'clear' && isKind(kind)) return set({ ...folders, [kind]: null });
      if (action === 'reset') {
        // A second reset, sent before the first was answered, takes nothing and must not forget what that one took
        if (folders.project !== null || folders.export !== null) forgotten = folders;
        return set({ project: null, export: null });
      }
      if (action === 'restore' && forgotten) {
        const restored = set(forgotten);
        forgotten = null;
        return restored;
      }
      return folders;
    },
  };
}

export type FolderSettings = ReturnType<typeof createFolderSettings>;
