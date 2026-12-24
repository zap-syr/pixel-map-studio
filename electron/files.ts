/**
 * Project files for the renderer: opening, and saving back to the same file. The page holds an id and the file
 * name, the paths stay here and are kept in documents.json over restarts.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { app, BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import type { OpenResult, SaveProjectResult } from '../src/types/desktop.ts';
import { MAX_PROJECT_BYTES } from '../src/types/project.ts';
import { CHANNELS } from './channels.ts';
import { messageBox, openDialog, saveDialog } from './dialogs.ts';
import {
  createRegistry,
  hashOf,
  isOpenable,
  isWritable,
  parseDocuments,
  saveStep,
  type DiskState,
  type DocumentEntry,
} from './documents.ts';
import { cleanFileName, extensionOf, SAVE_TYPES } from './fileNames.ts';
import { codeOf, defaultFolder, handleTrusted, rememberFolder, writeSafely } from './saving.ts';

const PROJECT_TYPE = SAVE_TYPES['pixelmap'] ?? 'pixelmap';
const NOT_WRITTEN: SaveProjectResult = { status: 'error', message: 'There is nothing to write' };

let registry = createRegistry();
/** One write of documents.json after the other. */
let stored: Promise<void> = Promise.resolve();
let external: string | null = null;

const documentsFile = () => join(app.getPath('userData'), 'documents.json');

function remember(entry: DocumentEntry): void {
  registry.put(entry);
  const text = JSON.stringify(registry.list());
  // A list that cannot be stored costs the binding after a restart, never a file
  stored = stored.then(() => writeSafely(documentsFile(), Buffer.from(text))).catch(() => {});
}

/** Lets the app quit only after the list of files is written. */
export const documentsStored = (): Promise<void> => stored;

async function readProjectFile(path: string, id: string = randomUUID()): Promise<OpenResult> {
  const name = basename(path);
  try {
    const info = await stat(path);
    if (!info.isFile()) return { status: 'error', message: `"${name}" is not a file.` };
    if (info.size > MAX_PROJECT_BYTES) {
      return { status: 'error', message: `"${name}" is too large to be a project file.` };
    }
    const data = await readFile(path);
    remember({ id, path });
    return { status: 'opened', id, fileName: name, data, revision: hashOf(data) };
  } catch (err) {
    return { status: 'error', message: `"${name}" could not be read${codeOf(err)}.` };
  }
}

async function openProject(window: BrowserWindow): Promise<OpenResult> {
  const { canceled, filePaths } = await openDialog(window, {
    defaultPath: defaultFolder(),
    filters: [{ name: PROJECT_TYPE, extensions: ['pixelmap', 'json'] }],
    properties: ['openFile'],
  });
  const path = filePaths[0];
  if (canceled || !path || !isOpenable(path)) return { status: 'none' };
  rememberFolder(dirname(path));
  return readProjectFile(path);
}

async function openDroppedProject(path: unknown): Promise<OpenResult> {
  if (typeof path !== 'string' || !isAbsolute(path) || !isOpenable(path)) return { status: 'none' };
  return readProjectFile(path);
}

/** Reads the file of an id again; the id then stands for what was read now. */
async function readProject(id: unknown): Promise<OpenResult> {
  const entry = registry.get(id);
  return entry ? readProjectFile(entry.path, entry.id) : { status: 'none' };
}

async function diskState(path: string): Promise<DiskState> {
  try {
    return { hash: hashOf(await readFile(path)) };
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable';
  }
}

async function ask(window: BrowserWindow, message: string, detail: string, buttons: string[], safe: string) {
  const { response } = await messageBox(window, {
    type: 'warning',
    message,
    detail,
    buttons,
    defaultId: buttons.indexOf(safe),
    cancelId: buttons.indexOf('Cancel'),
    noLink: true,
  });
  return buttons[response] ?? 'Cancel';
}

async function writeProject(id: string, path: string, data: Uint8Array): Promise<SaveProjectResult> {
  try {
    await writeSafely(path, data);
  } catch (err) {
    return { status: 'error', message: `"${basename(path)}" could not be written${codeOf(err)}.` };
  }
  remember({ id, path });
  rememberFolder(dirname(path));
  return { status: 'saved', id, fileName: basename(path), revision: hashOf(data) };
}

async function saveAs(
  window: BrowserWindow,
  entry: DocumentEntry | undefined,
  suggestedName: string,
  data: Uint8Array,
): Promise<SaveProjectResult> {
  // The present file, as a project file, in its folder
  const defaultPath = entry
    ? join(dirname(entry.path), `${basename(entry.path, extname(entry.path))}.pixelmap`)
    : join(defaultFolder(), suggestedName);
  const { canceled, filePath } = await saveDialog(window, {
    defaultPath,
    filters: [{ name: PROJECT_TYPE, extensions: ['pixelmap'] }],
  });
  if (canceled || !filePath) return { status: 'cancelled' };
  if (!isWritable(filePath)) return { status: 'error', message: 'The name of a project file ends with .pixelmap.' };
  return writeProject(randomUUID(), filePath, data);
}

async function saveProject(window: BrowserWindow, request: unknown): Promise<SaveProjectResult> {
  if (typeof request !== 'object' || request === null) return NOT_WRITTEN;
  const { id, revision, suggestedName, data, saveAs: asNew } = request as Record<string, unknown>;
  const name = cleanFileName(suggestedName);
  if (!(data instanceof Uint8Array) || data.length === 0 || data.length > MAX_PROJECT_BYTES) return NOT_WRITTEN;
  if (!name || extensionOf(name) !== 'pixelmap' || typeof asNew !== 'boolean') return NOT_WRITTEN;

  const entry = registry.get(id);
  const disk = entry && !asNew && isWritable(entry.path) ? await diskState(entry.path) : null;
  // Without a revision nothing is known about the content, so any file counts as changed
  const based = typeof revision === 'string' ? revision : '';
  const step = saveStep(entry && { path: entry.path, hash: based }, asNew, disk);
  if (!entry || step === 'dialog') return saveAs(window, entry, name, data);

  const file = basename(entry.path);
  let question: [message: string, detail: string];
  if (step === 'changed') {
    const answer = await ask(
      window,
      `"${file}" was changed outside this window since it was opened or saved here.`,
      'Overwriting it loses those changes.',
      ['Overwrite', 'Save as...', 'Cancel'],
      'Save as...',
    );
    if (answer === 'Cancel') return { status: 'cancelled' };
    if (answer === 'Save as...') return saveAs(window, entry, name, data);
  }
  if (step === 'missing') {
    question = [`"${file}" is no longer there.`, 'It was moved, renamed or deleted.'];
  } else if (step === 'unreadable') {
    question = [`"${file}" cannot be read, so it was not written.`, 'It may be locked, damaged or without permission.'];
  } else {
    const result = await writeProject(entry.id, entry.path, data);
    if (result.status !== 'error') return result;
    question = [`"${file}" could not be written.`, result.message];
  }
  const answer = await ask(window, ...question, ['Save as...', 'Cancel'], 'Save as...');
  return answer === 'Save as...' ? saveAs(window, entry, name, data) : { status: 'cancelled' };
}

/** The file the system asked to open; it waits until the page takes it. */
export function queueExternalProject(path: string): void {
  external = path;
}

export const hasExternalProject = (): boolean => external !== null;

async function takeExternalProject(): Promise<OpenResult> {
  const path = external;
  external = null;
  return path ? readProjectFile(path) : { status: 'none' };
}

export function registerFiles(isTrusted: (event: IpcMainInvokeEvent) => boolean): void {
  try {
    registry = createRegistry(parseDocuments(readFileSync(documentsFile(), 'utf8')));
  } catch {
    // No list yet
  }
  handleTrusted(isTrusted, CHANNELS.openProject, openProject);
  handleTrusted(isTrusted, CHANNELS.openDroppedProject, (_window, path) => openDroppedProject(path));
  handleTrusted(isTrusted, CHANNELS.readProject, (_window, id) => readProject(id));
  handleTrusted(isTrusted, CHANNELS.saveProject, saveProject);
  handleTrusted(isTrusted, CHANNELS.takeExternalProject, takeExternalProject);
}
