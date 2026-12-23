/** Runs sandboxed: only `electron` can be required, and the build puts everything else into this one file. */
import { contextBridge, ipcRenderer } from 'electron';
import type { BatchStartResult, DesktopBridge, SaveResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';

let flushHandler: (() => Promise<void>) | null = null;

ipcRenderer.on(CHANNELS.flush, () => {
  const done = () => ipcRenderer.send(CHANNELS.flushed);
  // Answered also without a handler (the app did not start), so the window still closes
  void Promise.resolve(flushHandler?.()).then(done, done);
});

const bridge: DesktopBridge = {
  platform: process.platform,
  saveFile: (fileName, data) => ipcRenderer.invoke(CHANNELS.saveFile, fileName, data) as Promise<SaveResult>,
  beginBatch: (fileNames) => ipcRenderer.invoke(CHANNELS.beginBatch, fileNames) as Promise<BatchStartResult>,
  writeBatchFile: (batchId, fileName, data) =>
    ipcRenderer.invoke(CHANNELS.writeBatchFile, batchId, fileName, data) as Promise<SaveResult>,
  onFlush: (handler) => {
    flushHandler = handler;
  },
};

contextBridge.exposeInMainWorld('pixelmapDesktop', bridge);
