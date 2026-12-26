/**
 * What Save does with the file of a project (pure), for the desktop app and the browser alike. A file is known by
 * a hash of what it held when it was last read or written, so a change made elsewhere is noticed.
 */
import { LEGACY_FILE_EXTENSION, PROJECT_FILE_EXTENSION } from '../types/project.ts';

/** The file as it is now: the hash of its content, or why there is none. */
export type DiskState = { hash: string } | 'missing' | 'unreadable';

/**
 * `dialog` asks for a place; `changed`, `missing` and `unreadable` put a question first. Only a project file is
 * written over: an opened .json, or a file of the former extension, stays as it is.
 */
export type SaveStep = 'write' | 'dialog' | 'changed' | 'missing' | 'unreadable';

const endsWithOneOf = (path: string, extensions: readonly string[]): boolean =>
  extensions.some((extension) => path.toLowerCase().endsWith(extension));

/** Names of project files, also of the former extension: what the system can ask the app to open. */
const PROJECT_EXTENSIONS = [PROJECT_FILE_EXTENSION, LEGACY_FILE_EXTENSION];
/** What the open dialogs offer. */
export const OPENABLE_EXTENSIONS: readonly string[] = [...PROJECT_EXTENSIONS, '.json'];

export const isWritable = (path: string): boolean => endsWithOneOf(path, [PROJECT_FILE_EXTENSION]);
export const isProjectFile = (path: string): boolean => endsWithOneOf(path, PROJECT_EXTENSIONS);
export const isOpenable = (path: string): boolean => endsWithOneOf(path, OPENABLE_EXTENSIONS);

/**
 * Whether the app has moved on from this file since the autosave that names it was written. `bound` is the file
 * noted apart from the autosave, null where nothing was noted.
 */
export const isLeftBehind = (fileId: string, bound: { id: string | null } | null | undefined): boolean =>
  Boolean(bound) && bound?.id !== fileId;

export function saveStep(
  entry: { path: string; hash: string } | undefined,
  saveAs: boolean,
  disk: DiskState | null,
): SaveStep {
  if (saveAs || !entry || !isWritable(entry.path) || disk === null) return 'dialog';
  if (typeof disk === 'string') return disk;
  return disk.hash === entry.hash ? 'write' : 'changed';
}
