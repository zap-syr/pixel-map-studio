/** Runs sandboxed: only `electron` can be required, and the build puts everything else into this one file. */
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { FileCommandId } from '../src/lib/fileCommands.ts';
import type {
  BatchStartResult,
  ClosingHandlers,
  DesktopBridge,
  OpenResult,
  SaveProjectResult,
  SaveResult,
} from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';

let flushHandler: (() => Promise<void>) | null = null;
let closingHandlers: ClosingHandlers | null = null;
let externalHandler: (() => void) | null = null;
let commandHandler: ((id: FileCommandId) => void) | null = null;

ipcRenderer.on(CHANNELS.flush, () => {
  const done = () => ipcRenderer.send(CHANNELS.flushed);
  // Answered also without a handler (the app did not start), so the window still closes
  void Promise.resolve(flushHandler?.()).then(done, done);
});

ipcRenderer.on(CHANNELS.closeStep, (_event, step: keyof ClosingHandlers) => {
  // Said at once: a page that cannot even say this hangs, and its window closes without it
  ipcRenderer.send(CHANNELS.closeStarted);
  const reply = (result: unknown) => ipcRenderer.send(CHANNELS.closeReply, result);
  void Promise.resolve(closingHandlers?.[step]()).then(
    // `discard` has nothing to return: true says that it was done
    (result) => reply(step === 'discard' && closingHandlers ? true : (result ?? null)),
    () => reply(null),
  );
});

ipcRenderer.on(CHANNELS.externalProject, () => externalHandler?.());
ipcRenderer.on(CHANNELS.command, (_event, id: FileCommandId) => commandHandler?.(id));

const open = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<OpenResult>;

const bridge: DesktopBridge = {
  platform: process.platform,
  saveFile: (fileName, data) => ipcRenderer.invoke(CHANNELS.saveFile, fileName, data) as Promise<SaveResult>,
  beginBatch: (fileNames) => ipcRenderer.invoke(CHANNELS.beginBatch, fileNames) as Promise<BatchStartResult>,
  writeBatchFile: (batchId, fileName, data) =>
    ipcRenderer.invoke(CHANNELS.writeBatchFile, batchId, fileName, data) as Promise<SaveResult>,
  openProject: () => open(CHANNELS.openProject),
  openDroppedProject: (file) => {
    // The path goes to the main process only; a file that was made by a script has none
    const path = webUtils.getPathForFile(file);
    return path ? open(CHANNELS.openDroppedProject, path) : Promise.resolve({ status: 'none' });
  },
  readProject: (id) => open(CHANNELS.readProject, id),
  saveProject: (request) => ipcRenderer.invoke(CHANNELS.saveProject, request) as Promise<SaveProjectResult>,
  takeExternalProject: () => open(CHANNELS.takeExternalProject),
  onExternalProject: (handler) => {
    externalHandler = handler;
    // A file that came before the page was ready is waiting
    handler?.();
  },
  onClosing: (handlers) => {
    closingHandlers = handlers;
  },
  closeWindow: () => ipcRenderer.send(CHANNELS.closeWindow),
  onCommand: (handler) => {
    commandHandler = handler;
  },
  onFlush: (handler) => {
    flushHandler = handler;
  },
};

contextBridge.exposeInMainWorld('pixelmapDesktop', bridge);
