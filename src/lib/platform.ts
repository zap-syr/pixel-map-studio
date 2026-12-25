/**
 * What differs between the browser and the desktop app: how files are saved and what happens before the window
 * closes. Without the desktop bridge everything is the browser's own behavior.
 */
import { viewStore } from '../store/viewStore';
import type { DesktopBridge } from '../types/desktop';
import { stopStrayContextMenu } from './contextTarget';
import type { FilePlatform } from './fileCommands';
import { flushAll } from './flush';
import { askReplace } from './replaceQuestion';

declare global {
  interface Window {
    screenmapDesktop?: DesktopBridge;
  }
}

/** A field that is committed on blur needs a moment to reach the state before it is stored. */
const COMMIT_WAIT_MS = 50;

export function getDesktop(): DesktopBridge | undefined {
  return typeof window === 'undefined' ? undefined : window.screenmapDesktop;
}

/** Which menus there are: those of the browser, or of the desktop app on this system. */
export function getMenuPlatform(): FilePlatform {
  const desktop = getDesktop();
  if (!desktop) return 'web';
  return desktop.platform === 'darwin' ? 'mac' : 'windows';
}

/** Called once at startup. */
export function initPlatform(): void {
  // A reload or a closed tab within the delay of an autosave must not lose the last step. What needs no waiting
  // is written at once; a project whose pictures are still on their way keeps its previous autosave
  window.addEventListener('pagehide', () => void flushAll());
  const desktop = getDesktop();
  if (!desktop) return;
  // The title bar makes room for the window buttons by this (see index.css)
  document.documentElement.dataset.platform = desktop.platform;
  // The browser keeps its own context menu
  window.addEventListener('contextmenu', stopStrayContextMenu);
  desktop.onFullScreen((full) => {
    document.documentElement.toggleAttribute('data-fullscreen', full);
    viewStore.setFullScreen(full);
  });
  desktop.onFlush(async () => {
    // A name still being typed is committed by leaving its field
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    await new Promise((resolve) => setTimeout(resolve, COMMIT_WAIT_MS));
    await flushAll();
  });
}

async function toBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

/** The name the file was saved under, null when the user cancelled. Throws when it could not be written. */
export async function saveNative(desktop: DesktopBridge, blob: Blob, fileName: string): Promise<string | null> {
  const result = await desktop.saveFile(fileName, await toBytes(blob));
  if (result.status === 'error') throw new Error(result.message);
  return result.status === 'saved' ? result.fileName : null;
}

/** Writes one file of a batch. */
export type BatchWriter = (blob: Blob, fileName: string) => Promise<void>;

/** One folder for all files of a batch; null when the user cancelled. */
export async function openBatchFolder(desktop: DesktopBridge, fileNames: string[]): Promise<BatchWriter | null> {
  let batch = await desktop.beginBatch(fileNames);
  while (batch.status === 'ask') {
    const { token, files, count } = batch;
    batch = await desktop.answerBatch(token, await askReplace({ files, count }));
  }
  if (batch.status === 'error') throw new Error(batch.message);
  if (batch.status === 'cancelled') return null;
  return async (blob, fileName) => {
    const result = await desktop.writeBatchFile(batch.batchId, fileName, await toBytes(blob));
    if (result.status === 'error') throw new Error(result.message);
  };
}
