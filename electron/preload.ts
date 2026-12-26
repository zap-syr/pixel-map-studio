/** Runs sandboxed: only `electron` can be required, and the build puts everything else into this one file. */
import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { CommandId } from '../src/lib/appCommands.ts';
import type {
  BatchStartResult,
  ClosingHandlers,
  DesktopBridge,
  DesktopSaveResult,
  FoldersState,
  OpenResult,
  RecentFile,
  SaveResult,
} from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';

let flushHandler: (() => Promise<void>) | null = null;
let closingHandlers: ClosingHandlers | null = null;
let externalHandler: ((name?: string) => void) | null = null;
let commandHandler: ((id: CommandId) => void) | null = null;
let recentHandler: ((files: RecentFile[]) => void) | null = null;
/** Kept here: it can be told before the page asks. */
let fullScreen = false;
let fullScreenHandler: ((fullScreen: boolean) => void) | null = null;

ipcRenderer.on(CHANNELS.flush, () => {
  const done = () => ipcRenderer.send(CHANNELS.flushed);
  // Answered also without a handler (the app did not start), so the window still closes
  void Promise.resolve(flushHandler?.()).then(done, done);
});

/** Answers the step that is not answered yet; only the first answer of a step is sent. */
let answerStep: ((result: unknown) => void) | null = null;

ipcRenderer.on(CHANNELS.closeStep, (_event, step: keyof ClosingHandlers) => {
  // Said at once: a page that cannot even say this hangs, and its window closes without it
  ipcRenderer.send(CHANNELS.closeStarted);
  const reply = (result: unknown) => {
    if (answerStep !== reply) return;
    answerStep = null;
    ipcRenderer.send(CHANNELS.closeReply, result);
  };
  answerStep = reply;
  void Promise.resolve(closingHandlers?.[step]()).then(
    (result) => reply(result ?? null),
    () => reply(null),
  );
});

// A page that hangs cannot answer this
ipcRenderer.on(CHANNELS.ping, () => ipcRenderer.send(CHANNELS.pong));
ipcRenderer.on(CHANNELS.externalProject, (_event, name?: string) => externalHandler?.(name));
ipcRenderer.on(CHANNELS.command, (_event, id: CommandId) => commandHandler?.(id));
ipcRenderer.on(CHANNELS.recentFiles, (_event, files: RecentFile[]) => recentHandler?.(files));
ipcRenderer.on(CHANNELS.fullScreen, (_event, full: boolean) => {
  fullScreen = full;
  fullScreenHandler?.(full);
});

const open = (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<OpenResult>;

const bridge: DesktopBridge = {
  platform: process.platform,
  folders: (request) => ipcRenderer.invoke(CHANNELS.folders, request) as Promise<FoldersState>,
  saveFile: (fileName, data) => ipcRenderer.invoke(CHANNELS.saveFile, fileName, data) as Promise<SaveResult>,
  beginBatch: (fileNames) => ipcRenderer.invoke(CHANNELS.beginBatch, fileNames) as Promise<BatchStartResult>,
  answerBatch: (token, replace) => ipcRenderer.invoke(CHANNELS.answerBatch, token, replace) as Promise<BatchStartResult>,
  writeBatchFile: (batchId, fileName, data) =>
    ipcRenderer.invoke(CHANNELS.writeBatchFile, batchId, fileName, data) as Promise<SaveResult>,
  openProject: () => open(CHANNELS.openProject),
  openDroppedProject: (file) => {
    // The path goes to the main process only; a file that was made by a script has none
    const path = webUtils.getPathForFile(file);
    return path ? open(CHANNELS.openDroppedProject, path) : Promise.resolve({ status: 'none' });
  },
  readProject: (id) => open(CHANNELS.readProject, id),
  saveProject: (request) => ipcRenderer.invoke(CHANNELS.saveProject, request) as Promise<DesktopSaveResult>,
  answerSave: (token, answer) => ipcRenderer.invoke(CHANNELS.answerSave, token, answer) as Promise<DesktopSaveResult>,
  takeExternalProject: () => open(CHANNELS.takeExternalProject),
  onExternalProject: (handler) => {
    externalHandler = handler;
    // A file that came before the page was ready is waiting
    handler?.();
  },
  onRecentFiles: (handler) => {
    recentHandler = handler;
    if (handler) ipcRenderer.send(CHANNELS.listRecent);
  },
  checkRecentFiles: () => ipcRenderer.send(CHANNELS.checkRecent),
  openRecentFile: (id) => open(CHANNELS.openRecent, id),
  removeRecentFile: (id) => ipcRenderer.send(CHANNELS.removeRecent, id),
  clearRecentFiles: () => ipcRenderer.send(CHANNELS.clearRecent),
  onClosing: (handlers) => {
    closingHandlers = handlers;
    if (handlers) return;
    // A page that lost its handlers (a render error) will not answer: the step ends with nothing done. Looked at a
    // moment later, as an effect that only runs again registers anew at once
    setTimeout(() => {
      if (!closingHandlers) answerStep?.(null);
    });
  },
  closeWindow: () => ipcRenderer.send(CHANNELS.closeWindow),
  onCommand: (handler) => {
    commandHandler = handler;
    // A command that made this window waits for it
    if (handler) ipcRenderer.send(CHANNELS.commandsReady);
  },
  showDocumentState: (unsaved, fileId) => ipcRenderer.send(CHANNELS.documentState, unsaved, fileId),
  boundDocument: () => ipcRenderer.sendSync(CHANNELS.boundDocument) as { id: string | null } | null,
  bindDocument: (id) => ipcRenderer.send(CHANNELS.bindDocument, id),
  autosaved: () => ipcRenderer.send(CHANNELS.autosaved),
  showMenuState: (state) => ipcRenderer.send(CHANNELS.menuState, state),
  paste: () => ipcRenderer.send(CHANNELS.paste),
  toggleFullScreen: () => ipcRenderer.send(CHANNELS.toggleFullScreen),
  onFullScreen: (handler) => {
    fullScreenHandler = handler;
    handler(fullScreen);
  },
  onFlush: (handler) => {
    flushHandler = handler;
  },
};

contextBridge.exposeInMainWorld('screenmapDesktop', bridge);
