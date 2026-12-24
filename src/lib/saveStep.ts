/**
 * What Save does with the file of a project (pure), for the desktop app and the browser alike. A file is known by
 * a hash of what it held when it was last read or written, so a change made elsewhere is noticed.
 */

/** The file as it is now: the hash of its content, or why there is none. */
export type DiskState = { hash: string } | 'missing' | 'unreadable';

/**
 * `dialog` asks for a place; `changed`, `missing` and `unreadable` put a question first. Only a project file is
 * written over: an opened .json stays as it is.
 */
export type SaveStep = 'write' | 'dialog' | 'changed' | 'missing' | 'unreadable';

export const isWritable = (path: string): boolean => /\.pixelmap$/i.test(path);
export const isOpenable = (path: string): boolean => /\.(pixelmap|json)$/i.test(path);

export function saveStep(
  entry: { path: string; hash: string } | undefined,
  saveAs: boolean,
  disk: DiskState | null,
): SaveStep {
  if (saveAs || !entry || !isWritable(entry.path) || disk === null) return 'dialog';
  if (typeof disk === 'string') return disk;
  return disk.hash === entry.hash ? 'write' : 'changed';
}
