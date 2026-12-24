/**
 * Writing files for the renderer. It never names a path: a single file goes where the save dialog says, the
 * files of a batch into the one folder the user has just chosen.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { BatchStartResult, SaveResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { cleanFileName, extensionOf, SAVE_TYPES } from './fileNames.ts';

const MAX_BATCH = 1000;
/** How many of the files that would be replaced are named in the question. */
const LISTED = 10;

interface Batch {
  /** Target path by the name the renderer announced. */
  paths: Map<string, string>;
}

/** One batch per window: a new one replaces the previous. */
const batches = new Map<number, Batch & { id: string }>();
let lastFolder: string | null = null;

/** Where the next dialog starts. */
export const defaultFolder = () => lastFolder ?? app.getPath('downloads');
export function rememberFolder(folder: string): void {
  lastFolder = folder;
}

/** Written next to the target first, so a failure never leaves half a file in place of a good one. */
export async function writeSafely(path: string, data: Uint8Array): Promise<void> {
  const temp = join(dirname(path), `.${randomUUID()}.tmp`);
  try {
    await writeFile(temp, data);
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

async function write(path: string, data: unknown): Promise<SaveResult> {
  if (!(data instanceof Uint8Array)) return { status: 'error', message: 'There is nothing to write' };
  try {
    await writeSafely(path, data);
    return { status: 'saved', fileName: basename(path) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return { status: 'error', message: `"${basename(path)}" could not be written${code ? ` (${code})` : ''}.` };
  }
}

async function saveFile(window: BrowserWindow, name: unknown, data: unknown): Promise<SaveResult> {
  const fileName = cleanFileName(name);
  if (!fileName) return { status: 'error', message: 'This kind of file cannot be saved' };
  const extension = extensionOf(fileName);
  const { canceled, filePath } = await dialog.showSaveDialog(window, {
    defaultPath: join(defaultFolder(), fileName),
    filters: [{ name: SAVE_TYPES[extension] ?? extension, extensions: [extension] }],
  });
  if (canceled || !filePath) return { status: 'cancelled' };
  const result = await write(filePath, data);
  // A folder that refused the file is no good place to start the next time
  if (result.status === 'saved') lastFolder = dirname(filePath);
  return result;
}

async function beginBatch(window: BrowserWindow, names: unknown): Promise<BatchStartResult> {
  if (!Array.isArray(names) || names.length === 0 || names.length > MAX_BATCH) {
    return { status: 'error', message: 'There is nothing to save' };
  }
  const cleaned = names.map(cleanFileName);
  if (cleaned.includes(null)) return { status: 'error', message: 'This kind of file cannot be saved' };
  // Very long names are cut: two of them must not end up as one file
  if (new Set(cleaned.map((name) => name?.toLowerCase())).size !== cleaned.length) {
    return { status: 'error', message: 'Two of the files would get the same name. Shorten the names.' };
  }

  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: `Choose a folder for ${names.length} files`,
    buttonLabel: 'Save here',
    defaultPath: defaultFolder(),
    properties: ['openDirectory', 'createDirectory'],
  });
  const folder = filePaths[0];
  if (canceled || !folder) return { status: 'cancelled' };

  const existing = cleaned.filter((name): name is string => name !== null && existsSync(join(folder, name)));
  if (existing.length > 0) {
    const rest = existing.length - LISTED;
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      buttons: ['Replace', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      message:
        existing.length === 1
          ? 'This folder already has one of the files. Replace it?'
          : `This folder already has ${existing.length} of the files. Replace them?`,
      detail: [...existing.slice(0, LISTED), ...(rest > 0 ? [`and ${rest} more`] : [])].join('\n'),
    });
    if (response !== 0) return { status: 'cancelled' };
  }

  lastFolder = folder;
  const id = randomUUID();
  const paths = new Map(names.map((name, i) => [name as string, join(folder, cleaned[i] as string)]));
  batches.set(window.id, { id, paths });
  return { status: 'ready', batchId: id };
}

async function writeBatchFile(window: BrowserWindow, id: unknown, name: unknown, data: unknown): Promise<SaveResult> {
  const batch = batches.get(window.id);
  const path = batch && batch.id === id && typeof name === 'string' ? batch.paths.get(name) : undefined;
  if (!path) return { status: 'error', message: 'This file was not announced' };
  return write(path, data);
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
  handle(CHANNELS.writeBatchFile, (window, id, name, data) => writeBatchFile(window, id, name, data));
}
