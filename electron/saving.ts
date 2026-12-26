/**
 * Writing files for the renderer. It never names a path: a single file goes where the save dialog says, the
 * files of a batch into the one folder the user has just chosen.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { open, readlink, realpath, rename, rm, stat } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { fileReason } from '../src/lib/fileErrors.ts';
import type { BatchStartResult, FolderKind, SaveResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { openDialog, saveDialog } from './dialogs.ts';
import { cleanFileName, extensionOf, SAVE_TYPES } from './fileNames.ts';
import { createFolderSettings, parseFolders, type FolderSettings } from './folderSettings.ts';

/** Every output of every map a project can hold: 128 maps of 64 outputs. */
const MAX_BATCH = 8192;
/** How many of the files that would be replaced are named in the question. */
const LISTED = 10;

interface Batch {
  /** Target path by the name the renderer announced. */
  paths: Map<string, string>;
}

/** A batch that waits for the answer about the files its folder already has. */
interface AskedBatch {
  token: string;
  folder: string;
  /** The names the renderer announced, and the files they become. */
  names: string[];
  cleaned: string[];
  /** The files that were there when it was asked: only these may be replaced. */
  existing: Set<string>;
}

/** One batch per window: a new one replaces the previous. */
const batches = new Map<number, Batch & { id: string }>();
const askedBatches = new Map<number, AskedBatch>();
let lastFolder: string | null = null;

/** The folder used last (Downloads before one was), then Documents: a dialog starts in the first that is there. */
const fallbackFolders = () => [lastFolder ?? app.getPath('downloads'), app.getPath('documents')];
export function rememberFolder(folder: string): void {
  lastFolder = folder;
}

const foldersFile = () => join(app.getPath('userData'), 'folders.json');
let folderSettings: FolderSettings | null = null;
/** One write of folders.json after the other. */
let foldersStored: Promise<void> = Promise.resolve();

/** Made on the first use: the folder of the app data is set while the app starts. */
function folders(): FolderSettings {
  if (folderSettings) return folderSettings;
  let text = '';
  try {
    text = readFileSync(foldersFile(), 'utf8');
  } catch {
    // None were chosen yet
  }
  folderSettings = createFolderSettings(parseFolders(text), {
    save: (next) => {
      const data = Buffer.from(JSON.stringify(next));
      // Folders that cannot be stored are forgotten at the next start, nothing else is lost
      foldersStored = foldersStored.then(() => writeSafely(foldersFile(), data)).catch(() => {});
    },
    isDirectory: (path) =>
      stat(path).then(
        (info) => info.isDirectory(),
        () => false,
      ),
    fallbacks: fallbackFolders,
  });
  return folderSettings;
}

/** Where a dialog for this kind of file starts. */
export const startFolder = (kind: FolderKind): Promise<string> => folders().start(kind);

/** Why a file operation failed, for the end of a message. */
export const codeOf = (err: unknown): string => fileReason((err as NodeJS.ErrnoException).code);

/** The file a path stands for: a link stays a link, what it points to is written, also when that is gone. */
async function targetOf(path: string): Promise<string> {
  try {
    return await realpath(path);
  } catch {
    try {
      return resolve(dirname(path), await readlink(path));
    } catch {
      return path;
    }
  }
}

async function modeOf(path: string): Promise<number | null> {
  try {
    return (await stat(path)).mode & 0o777;
  } catch {
    return null;
  }
}

/** Network shares, exFAT and the like may not have permissions or a flush; a full or failing disk still counts. */
const UNSUPPORTED = new Set(['EINVAL', 'ENOTSUP', 'ENOSYS', 'EPERM']);
const whereSupported = (step: Promise<void>) =>
  step.catch((err: NodeJS.ErrnoException) => {
    if (!UNSUPPORTED.has(err.code ?? '')) throw err;
  });

/**
 * Written next to the target first and flushed to the disk, so neither a failure nor a power cut leaves half a file
 * in place of a good one. A file keeps its mode; a read-only one is refused, as a rename would silently replace it.
 */
export async function writeSafely(path: string, data: Uint8Array): Promise<void> {
  const target = await targetOf(path);
  const mode = await modeOf(target);
  if (mode !== null && (mode & 0o200) === 0) throw Object.assign(new Error('The file is read-only'), { code: 'EACCES' });
  const temp = join(dirname(target), `.${randomUUID()}.tmp`);
  try {
    const file = await open(temp, 'wx');
    try {
      await file.writeFile(data);
      // Set on the open file: the one given to `open` is reduced by the umask
      if (mode !== null) await whereSupported(file.chmod(mode));
      await whereSupported(file.sync());
    } finally {
      await file.close();
    }
    await rename(temp, target);
  } finally {
    await rm(temp, { force: true });
  }
}

/** A small file of the app in the folder of its data, written as safely as those of the user. */
export function createStoredFile(name: string) {
  const path = () => join(app.getPath('userData'), name);
  /** What the file holds. A write that fails leaves it, so the next write of the same text tries again. */
  let held: string | undefined;
  let writing: Promise<void> = Promise.resolve();
  return {
    /** Undefined where there is no file or it cannot be read. */
    read(): string | undefined {
      try {
        held = readFileSync(path(), 'utf8');
      } catch {
        held = undefined;
      }
      return held;
    },
    /** One write after the other. A failure costs what was to be remembered, never a file of the user. */
    write(text: string): void {
      writing = writing
        .then(async () => {
          if (text === held) return;
          await writeSafely(path(), Buffer.from(text));
          held = text;
        })
        .catch(() => {});
    },
    /** Resolves once everything so far is written. */
    written: (): Promise<void> => writing,
  };
}

async function write(path: string, data: unknown): Promise<SaveResult> {
  if (!(data instanceof Uint8Array)) return { status: 'error', message: 'There is nothing to write' };
  try {
    await writeSafely(path, data);
    return { status: 'saved', fileName: basename(path) };
  } catch (err) {
    return { status: 'error', message: `"${basename(path)}" could not be written${codeOf(err)}.` };
  }
}

async function saveFile(window: BrowserWindow, name: unknown, data: unknown): Promise<SaveResult> {
  const fileName = cleanFileName(name);
  if (!fileName) return { status: 'error', message: 'This kind of file cannot be saved' };
  const extension = extensionOf(fileName);
  const { canceled, filePath } = await saveDialog(window, {
    defaultPath: join(await startFolder('export'), fileName),
    filters: [{ name: SAVE_TYPES[extension] ?? extension, extensions: [extension] }],
  });
  if (canceled || !filePath) return { status: 'cancelled' };
  const result = await write(filePath, data);
  // A folder that refused the file is no good place to start the next time
  if (result.status === 'saved') lastFolder = dirname(filePath);
  return result;
}

/** Ready to write, unless the folder has a file that was not agreed to be replaced. */
function startBatch(window: BrowserWindow, batch: Omit<AskedBatch, 'token'>): BatchStartResult {
  const { folder, names, cleaned } = batch;
  const existing = cleaned.filter((name) => existsSync(join(folder, name)));
  if (existing.some((name) => !batch.existing.has(name))) {
    const token = randomUUID();
    askedBatches.set(window.id, { token, folder, names, cleaned, existing: new Set(existing) });
    return { status: 'ask', token, files: existing.slice(0, LISTED), count: existing.length };
  }

  lastFolder = folder;
  const id = randomUUID();
  const paths = new Map(names.map((name, i) => [name, join(folder, cleaned[i] as string)]));
  batches.set(window.id, { id, paths });
  return { status: 'ready', batchId: id };
}

/** Anything but a yes to the question that is open cancels, and a question is answered once. */
function answerBatch(window: BrowserWindow, token: unknown, replace: unknown): BatchStartResult {
  const asked = askedBatches.get(window.id);
  if (!asked || asked.token !== token) return { status: 'cancelled' };
  askedBatches.delete(window.id);
  return replace === true ? startBatch(window, asked) : { status: 'cancelled' };
}

async function beginBatch(window: BrowserWindow, names: unknown): Promise<BatchStartResult> {
  askedBatches.delete(window.id);
  if (!Array.isArray(names) || names.length === 0) return { status: 'error', message: 'There is nothing to save' };
  if (names.length > MAX_BATCH) {
    return { status: 'error', message: `One export writes up to ${MAX_BATCH} files. Export fewer at a time.` };
  }
  const cleaned = names.map(cleanFileName);
  if (cleaned.includes(null)) return { status: 'error', message: 'This kind of file cannot be saved' };
  // Very long names are cut: two of them must not end up as one file
  if (new Set(cleaned.map((name) => name?.toLowerCase())).size !== cleaned.length) {
    return { status: 'error', message: 'Two of the files would get the same name. Shorten the names.' };
  }

  const { canceled, filePaths } = await openDialog(window, {
    title: `Choose a folder for ${names.length} files`,
    buttonLabel: 'Save here',
    defaultPath: await startFolder('export'),
    properties: ['openDirectory', 'createDirectory'],
  });
  const folder = filePaths[0];
  if (canceled || !folder) return { status: 'cancelled' };
  return startBatch(window, { folder, names: names as string[], cleaned: cleaned as string[], existing: new Set() });
}

async function writeBatchFile(window: BrowserWindow, id: unknown, name: unknown, data: unknown): Promise<SaveResult> {
  const batch = batches.get(window.id);
  const path = batch && batch.id === id && typeof name === 'string' ? batch.paths.get(name) : undefined;
  if (!path) return { status: 'error', message: 'This file was not announced' };
  return write(path, data);
}

/** The folder the user picks for the settings, or null when the dialog is left without one. */
async function chooseFolder(window: BrowserWindow, start: string): Promise<string | null> {
  const { canceled, filePaths } = await openDialog(window, {
    title: 'Choose a folder',
    defaultPath: start,
    properties: ['openDirectory', 'createDirectory'],
  });
  return canceled ? null : (filePaths[0] ?? null);
}

/** `isTrusted` checks that the call comes from the app's own page. */
export function handleTrusted<T>(
  isTrusted: (event: IpcMainInvokeEvent) => boolean,
  channel: string,
  run: (window: BrowserWindow, ...args: unknown[]) => Promise<T>,
): void {
  ipcMain.handle(channel, (event, ...args: unknown[]) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || !isTrusted(event)) throw new Error('Not allowed');
    return run(window, ...args);
  });
}

export function registerSaving(isTrusted: (event: IpcMainInvokeEvent) => boolean): void {
  const handle = <T>(channel: string, run: (window: BrowserWindow, ...args: unknown[]) => Promise<T>) =>
    handleTrusted(isTrusted, channel, run);
  handle(CHANNELS.saveFile, (window, name, data) => saveFile(window, name, data));
  handle(CHANNELS.beginBatch, (window, names) => beginBatch(window, names));
  handle(CHANNELS.answerBatch, async (window, token, replace) => answerBatch(window, token, replace));
  handle(CHANNELS.writeBatchFile, (window, id, name, data) => writeBatchFile(window, id, name, data));
  handle(CHANNELS.folders, (window, request) => folders().request(request, (start) => chooseFolder(window, start)));
}
