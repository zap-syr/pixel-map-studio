/**
 * Project files for the renderer: opening, and saving back to the same file. The page holds an id and the file
 * name, the paths stay here and are kept in documents.json over restarts.
 */
import { randomUUID } from 'node:crypto';
import { basename, dirname, extname, isAbsolute, join } from 'node:path';
import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { DesktopSaveResult, FileQuestion, OpenResult, SaveProjectResult } from '../src/types/desktop.ts';
import { MAX_PROJECT_BYTES, PROJECT_FILE_EXTENSION } from '../src/types/project.ts';
import { CHANNELS } from './channels.ts';
import { openDialog, saveDialog } from './dialogs.ts';
import {
  createRegistry,
  frameState,
  hashOf,
  isDocumentId,
  isOpenable,
  isWritable,
  OPENABLE_EXTENSIONS,
  parseBound,
  parseDocuments,
  saveStep,
  type DiskState,
  type DocumentEntry,
} from './documents.ts';
import { cleanFileName, extensionOf, SAVE_TYPES } from './fileNames.ts';
import { rootOf, troubleOf } from './driveQueue.ts';
import { userFiles } from './fileCalls.ts';
import {
  askDrive,
  checkRecent,
  clearRecent,
  loadRecent,
  markRecent,
  noteRecent,
  recentEntry,
  recentFiles,
  recentStored,
  removeRecent,
  setCurrentRecent,
} from './recentFiles.ts';
import { recentLabels } from './recentList.ts';
import { codeOf, createStoredFile, handleTrusted, rememberFolder, startFolder } from './saving.ts';

/** The extension as the dialogs of Electron take it, without the dot. */
const EXTENSION = PROJECT_FILE_EXTENSION.slice(1);
const PROJECT_TYPE = SAVE_TYPES[EXTENSION] ?? EXTENSION;
const NOT_WRITTEN: SaveProjectResult = { status: 'error', message: 'There is nothing to write' };

let registry = createRegistry();
/** A file the system asked to open, or an entry of the recent files chosen in the system menu. */
export type ExternalProject = string | { recent: string };
let external: ExternalProject | null = null;

/** A list that cannot be stored costs the binding after a restart, never a file. */
const documentsFile = createStoredFile('documents.json');

function remember(entry: DocumentEntry): void {
  registry.put(entry);
  documentsFile.write(JSON.stringify(registry.list()));
}

/**
 * The file of the project on screen, noted apart from the autosave: Chromium writes localStorage late, so after a
 * killed app the autosave can still belong to the file before. This is written and flushed at once.
 */
let bound: { id: string | null } | undefined;
const boundFile = createStoredFile('current-document.json');

/**
 * Also for the id it has: every save says it, so a note that could not be written is written then. A file that is
 * the project's, opened or saved, is a recent one.
 */
function bind(id: unknown): void {
  if (id !== null && !isDocumentId(id)) return;
  bound = { id };
  boundFile.write(JSON.stringify(bound));
  const path = registry.get(id)?.path;
  if (path) noteRecent(path);
}

/** Lets the app quit only after these files are written. */
export const documentsStored = async (): Promise<void> => {
  await Promise.all([documentsFile.written(), boundFile.written(), recentStored()]);
};

/** `instead`: what an error leads to where it is not the message. */
async function readProjectFile(
  path: string,
  id: string = randomUUID(),
  instead?: (err: unknown) => OpenResult | undefined,
): Promise<OpenResult> {
  const name = basename(path);
  try {
    const info = await userFiles.call('stat', path);
    if (!info.isFile) return { status: 'error', message: `"${name}" is not a file.` };
    if (info.size > MAX_PROJECT_BYTES) {
      return { status: 'error', message: `"${name}" is too large to be a project file.` };
    }
    const data = await userFiles.call('read', path);
    remember({ id, path });
    return { status: 'opened', id, fileName: name, data, revision: hashOf(data) };
  } catch (err) {
    return instead?.(err) ?? { status: 'error', message: `"${name}" could not be read${codeOf(err)}.` };
  }
}

async function openProject(window: BrowserWindow): Promise<OpenResult> {
  const { canceled, filePaths } = await openDialog(window, {
    defaultPath: await startFolder('project'),
    filters: [{ name: PROJECT_TYPE, extensions: OPENABLE_EXTENSIONS.map((extension) => extension.slice(1)) }],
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

/**
 * An entry of the recent files: the page names it, the path is that of the list. A file that is gone or cannot be
 * reached is a missing one; asking again while the drive is silent waits for the same answer.
 */
async function openRecent(id: unknown): Promise<OpenResult> {
  const entry = recentEntry(id);
  if (!entry || !isOpenable(entry.path)) return { status: 'none' };
  const { path } = entry;
  const missing = (): OpenResult => ({
    status: 'missing',
    recent: entry.id,
    fileName: basename(path),
    folder: dirname(path),
  });
  const result = await askDrive({
    key: `open ${path}`,
    root: rootOf(path, process.platform === 'win32'),
    work: async () => {
      let lost = false;
      const troubled = (err: unknown) => {
        const trouble = troubleOf(err);
        lost = trouble === 'unreachable';
        return trouble && missing();
      };
      const absent = await userFiles.call('stat', path).then(() => undefined, troubled);
      const value = absent ?? (await readProjectFile(path, randomUUID(), troubled));
      return { value, lost };
    },
    lost: missing,
  });
  markRecent(entry.id, result.status === 'missing');
  // A folder that did not answer is no place for the next dialog to start in
  if (result.status === 'opened') rememberFolder(dirname(path));
  return result;
}

/** Reads the file of an id again; the id then stands for what was read now. */
async function readProject(id: unknown): Promise<OpenResult> {
  const entry = registry.get(id);
  return entry ? readProjectFile(entry.path, entry.id) : { status: 'none' };
}

async function diskState(path: string): Promise<DiskState> {
  try {
    return { hash: hashOf(await userFiles.call('read', path)) };
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : 'unreadable';
  }
}

async function writeProject(id: string, path: string, data: Uint8Array): Promise<SaveProjectResult> {
  try {
    await userFiles.call('write', path, data);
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
    ? join(dirname(entry.path), `${basename(entry.path, extname(entry.path))}${PROJECT_FILE_EXTENSION}`)
    : join(await startFolder('project'), suggestedName);
  const { canceled, filePath } = await saveDialog(window, {
    defaultPath,
    filters: [{ name: PROJECT_TYPE, extensions: [EXTENSION] }],
  });
  if (canceled || !filePath) return { status: 'cancelled' };
  if (!isWritable(filePath)) return { status: 'error', message: `The name of a project file ends with ${PROJECT_FILE_EXTENSION}.` };
  return writeProject(randomUUID(), filePath, data);
}

/** A save that waits for the answer to a question; the data stays here. */
interface AskedSave {
  token: string;
  entry: DocumentEntry;
  name: string;
  data: Uint8Array;
  question: FileQuestion;
  /** Hash of the changed content the question is about: only that may be written over. */
  seen: string;
}

/** One per window: a new save drops the question of the one before. */
const askedSaves = new Map<number, AskedSave>();

/** Writes the file of the project if it still holds `accepted`, else asks about what it has become. */
async function writeOrAsk(
  window: BrowserWindow,
  { entry, name, data }: Pick<AskedSave, 'entry' | 'name' | 'data'>,
  accepted: string,
): Promise<DesktopSaveResult> {
  const disk = await diskState(entry.path);
  const step = saveStep({ path: entry.path, hash: accepted }, false, disk);
  const file = basename(entry.path);
  let question: FileQuestion;
  if (step === 'missing' || step === 'unreadable') question = { kind: step, name: file };
  else if (step === 'changed') question = { kind: 'changed', name: file };
  else {
    const result = await writeProject(entry.id, entry.path, data);
    if (result.status !== 'error') return result;
    question = { kind: 'unwritable', name: file, problem: result.message };
  }
  const token = randomUUID();
  const seen = typeof disk === 'string' ? '' : disk.hash;
  askedSaves.set(window.id, { token, entry, name, data, question, seen });
  return { status: 'ask', token, question };
}

/**
 * The answer to the question that is open, taken once; anything that does not fit it writes nothing. An overwrite
 * is for a changed file only, and for the content it had when asked.
 */
async function answerSave(window: BrowserWindow, token: unknown, answer: unknown): Promise<DesktopSaveResult> {
  const asked = askedSaves.get(window.id);
  if (!asked || asked.token !== token) return { status: 'cancelled' };
  askedSaves.delete(window.id);
  if (answer === 'saveAs') return saveAs(window, asked.entry, asked.name, asked.data);
  if (answer === 'overwrite' && asked.question.kind === 'changed') return writeOrAsk(window, asked, asked.seen);
  return { status: 'cancelled' };
}

async function saveProject(window: BrowserWindow, request: unknown): Promise<DesktopSaveResult> {
  askedSaves.delete(window.id);
  if (typeof request !== 'object' || request === null) return NOT_WRITTEN;
  const { id, revision, suggestedName, data, saveAs: asNew } = request as Record<string, unknown>;
  const name = cleanFileName(suggestedName);
  if (!(data instanceof Uint8Array) || data.length === 0 || data.length > MAX_PROJECT_BYTES) return NOT_WRITTEN;
  if (!name || extensionOf(name) !== EXTENSION || typeof asNew !== 'boolean') return NOT_WRITTEN;

  const entry = registry.get(id);
  if (!entry || asNew || !isWritable(entry.path)) return saveAs(window, entry, name, data);
  // Without a revision nothing is known about the content, so any file counts as changed
  return writeOrAsk(window, { entry, name, data }, typeof revision === 'string' ? revision : '');
}

/** The file the system asked to open; it waits until the page takes it. */
export function queueExternalProject(file: ExternalProject): void {
  external = file;
}

export const hasExternalProject = (): boolean => external !== null;

/** What the page calls the waiting file while it is being read. */
export function externalName(): string | undefined {
  if (external === null) return undefined;
  const path = typeof external === 'string' ? external : recentEntry(external.recent)?.path;
  return path === undefined ? undefined : recentLabels([path], process.platform === 'win32')[0]?.name;
}

async function takeExternalProject(): Promise<OpenResult> {
  const file = external;
  external = null;
  if (file === null) return { status: 'none' };
  return typeof file === 'string' ? readProjectFile(file) : openRecent(file.recent);
}

/** The window of macOS shows the state of its document itself; the path comes from here, not from the page. */
function showDocumentState(window: BrowserWindow, unsaved: unknown, id: unknown): void {
  const { edited, path } = frameState(registry, unsaved, id);
  window.setDocumentEdited(edited);
  window.setRepresentedFilename(path);
}

export function registerFiles(isTrusted: (event: Pick<IpcMainInvokeEvent, 'senderFrame'>) => boolean): void {
  ipcMain.on(CHANNELS.documentState, (event, unsaved, id) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || !isTrusted(event)) return;
    // Which file is on screen is what the page says: after a killed app it is not the one noted last
    setCurrentRecent(registry.get(id)?.path);
    if (process.platform === 'darwin') showDocumentState(window, unsaved, id);
  });
  registry = createRegistry(parseDocuments(documentsFile.read() ?? ''));
  bound = parseBound(boundFile.read() ?? '');
  loadRecent();
  ipcMain.on(CHANNELS.listRecent, (event) => {
    if (isTrusted(event)) event.sender.send(CHANNELS.recentFiles, recentFiles());
  });
  ipcMain.on(CHANNELS.checkRecent, (event) => {
    if (isTrusted(event)) checkRecent();
  });
  ipcMain.on(CHANNELS.removeRecent, (event, id) => {
    if (isTrusted(event)) removeRecent(id);
  });
  ipcMain.on(CHANNELS.clearRecent, (event) => {
    if (isTrusted(event)) clearRecent();
  });
  handleTrusted(isTrusted, CHANNELS.openRecent, (_window, id) => openRecent(id));
  // Asked in one blocking call, before the page makes its first state of the autosave
  ipcMain.on(CHANNELS.boundDocument, (event) => {
    event.returnValue = (isTrusted(event) && bound) || null;
  });
  ipcMain.on(CHANNELS.bindDocument, (event, id) => {
    if (isTrusted(event)) bind(id);
  });
  handleTrusted(isTrusted, CHANNELS.openProject, openProject);
  handleTrusted(isTrusted, CHANNELS.openDroppedProject, (_window, path) => openDroppedProject(path));
  handleTrusted(isTrusted, CHANNELS.readProject, (_window, id) => readProject(id));
  handleTrusted(isTrusted, CHANNELS.saveProject, saveProject);
  handleTrusted(isTrusted, CHANNELS.answerSave, answerSave);
  handleTrusted(isTrusted, CHANNELS.takeExternalProject, takeExternalProject);
}
