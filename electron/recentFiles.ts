/**
 * The recent files, kept in recent-files.json: paths stay here, the page gets an id for each. Also feeds the lists
 * of the system (jump list of Windows, Dock of macOS).
 */
import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { parse } from 'node:path';
import { app } from 'electron';
import { within } from '../src/lib/within.ts';
import type { RecentFile } from '../src/types/desktop.ts';
import { isProjectFile, parseDocuments, type DocumentEntry } from './documents.ts';
import { addRecent, MAX_RECENT, recentLabels, samePath } from './recentList.ts';
import { createStoredFile } from './saving.ts';

/** How long a file has to say whether it is there; after that it counts as there. */
export const CHECK_LIMIT_MS = 3000;
/** A check of a drive that does not answer holds a thread of the file system: some stay free for the app. */
const MAX_CHECKS = 2;

const file = createStoredFile('recent-files.json');
let entries: DocumentEntry[] = [];
let current: string | undefined;
const missing = new Set<string>();
/** Checks to be made, by entry id, and the drives or shares one is made of now. */
const waiting = new Map<string, DocumentEntry>();
const checking = new Set<string>();
let changed = () => {};
let shown = '[]';

const windows = () => process.platform === 'win32';
/** The system has lists of its own only on these. */
const hasSystemList = () => process.platform === 'win32' || process.platform === 'darwin';

export function recentFiles(): RecentFile[] {
  const labels = recentLabels(entries.map((entry) => entry.path), windows());
  return entries.map(({ id, path }, index) => ({
    id,
    path,
    ...labels[index]!,
    missing: missing.has(id),
    current: current !== undefined && samePath(path, current, windows()),
  }));
}

function tell(): void {
  const now = JSON.stringify(recentFiles());
  if (now === shown) return;
  shown = now;
  changed();
}

/** `listener` hears of each change of what `recentFiles` gives. */
export function watchRecent(listener: () => void): void {
  changed = listener;
}

function keep(next: DocumentEntry[]): void {
  entries = next;
  file.write(JSON.stringify(entries));
  tell();
}

export function loadRecent(): void {
  entries = parseDocuments(file.read() ?? '').slice(0, MAX_RECENT);
  missing.clear();
  shown = JSON.stringify(recentFiles());
}

export const recentStored = (): Promise<void> => file.written();

/** The file of this path was opened or saved as the project. */
export function noteRecent(path: string): void {
  const next = addRecent(entries, path, randomUUID, windows());
  missing.delete(next[0]!.id);
  // The jump list takes only the type that belongs to the app, and only such a file opens from the Dock
  if (hasSystemList() && isProjectFile(path)) app.addRecentDocument(path);
  keep(next);
}

export const recentEntry = (id: unknown): DocumentEntry | undefined => entries.find((entry) => entry.id === id);

export function removeRecent(id: unknown): void {
  if (recentEntry(id)) keep(entries.filter((entry) => entry.id !== id));
}

export function clearRecent(): void {
  missing.clear();
  waiting.clear();
  if (hasSystemList()) app.clearRecentDocuments();
  keep([]);
}

/** The file of the project on screen, which the menu checks. */
export function setCurrentRecent(path: string | undefined): void {
  current = path;
  tell();
}

export function markRecent(id: string, gone: boolean): void {
  if (gone) missing.add(id);
  else missing.delete(id);
  tell();
}

/** Only an answer that there is no such file counts. */
export const isGone = (err: unknown): boolean => ['ENOENT', 'ENOTDIR'].includes((err as NodeJS.ErrnoException).code ?? '');

function checkNext(): void {
  for (const [id, { path }] of waiting) {
    if (checking.size >= MAX_CHECKS) return;
    // One at a time for a drive or share, so one that does not answer holds up only its own files
    const root = parse(path).root.toLowerCase();
    if (checking.has(root)) continue;
    waiting.delete(id);
    checking.add(root);
    const gone = stat(path).then(() => false, isGone);
    void within(gone, CHECK_LIMIT_MS).then((answer) => {
      if (recentEntry(id)) markRecent(id, answer === true);
    });
    // The drive is free for the next check only once it has answered
    void gone.then(() => {
      checking.delete(root);
      checkNext();
    });
  }
}

/** Looks whether the files are still there, without anyone waiting for it. */
export function checkRecent(): void {
  for (const entry of entries) waiting.set(entry.id, entry);
  checkNext();
}
