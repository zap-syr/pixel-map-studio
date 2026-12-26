/** The list of recent files and what a menu shows of it (pure). */
import { posix, win32 } from 'node:path';
import { PROJECT_FILE_EXTENSION } from '../src/types/project.ts';
import type { DocumentEntry } from './documents.ts';

export const MAX_RECENT = 10;
/** How long a label of the system menu of macOS gets: it does not cut long ones itself. */
export const MAC_LABEL_LENGTH = 31;
const MAC_FOLDER_LENGTH = 16;

const pathsOf = (windows: boolean) => (windows ? win32 : posix);

/** On Windows neither the case nor the kind of slash tells two files apart. */
export function samePath(a: string, b: string, windows: boolean): boolean {
  const key = (path: string) => {
    const normal = pathsOf(windows).normalize(path);
    return windows ? normal.toLowerCase() : normal;
  };
  return key(a) === key(b);
}

/** The list with `path` as the newest, once; an entry that was there keeps its id. */
export function addRecent(
  list: readonly DocumentEntry[],
  path: string,
  newId: () => string,
  windows: boolean,
): DocumentEntry[] {
  const known = list.find((entry) => samePath(entry.path, path, windows));
  const rest = list.filter((entry) => entry !== known);
  return [{ id: known?.id ?? newId(), path }, ...rest].slice(0, MAX_RECENT);
}

export interface RecentLabel {
  name: string;
  folder?: string;
}

/** The extension every project file has is left out; any other says what kind of file it is. */
function nameOf(path: string, windows: boolean): string {
  const base = pathsOf(windows).basename(path);
  const own = base.length > PROJECT_FILE_EXTENSION.length && base.toLowerCase().endsWith(PROJECT_FILE_EXTENSION);
  return own ? base.slice(0, -PROJECT_FILE_EXTENSION.length) : base;
}

/** Names for the files; of equal ones each gets the shortest end of its folder that no other has. */
export function recentLabels(paths: readonly string[], windows: boolean): RecentLabel[] {
  const { dirname, sep } = pathsOf(windows);
  const names = paths.map((path) => nameOf(path, windows));
  const folders = paths.map((path) => dirname(path).split(windows ? /[\\/]+/ : /\/+/).filter(Boolean));
  return names.map((name, index) => {
    const others = names.flatMap((other, i) => (i !== index && other.toLowerCase() === name.toLowerCase() ? [i] : []));
    if (others.length === 0) return { name };
    const own = folders[index]!;
    const end = (parts: string[], length: number) => parts.slice(-length).join(sep);
    let length = 1;
    const shared = () => others.some((i) => end(folders[i]!, length).toLowerCase() === end(own, length).toLowerCase());
    while (length < own.length && shared()) length++;
    return { name, folder: end(own, length) || sep };
  });
}

const cut = (text: string, length: number): string =>
  text.length <= length ? text : `${text.slice(0, length - 3).trimEnd()}...`;

export function macLabel({ name, folder }: RecentLabel): string {
  const tail = folder ? ` - ${cut(folder, MAC_FOLDER_LENGTH)}` : '';
  return cut(name, MAC_LABEL_LENGTH - tail.length) + tail;
}
