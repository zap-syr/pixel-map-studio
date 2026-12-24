/** Progress texts of the exports, shared by the sidebars. */
import { getDesktop } from './platform';

export const RENDERING = 'Rendering...';

/**
 * Said after a batch. A browser does not tell what became of a download, which its own dialog may still cancel;
 * the desktop app has written the files.
 */
export const doneText = (): string => (getDesktop() ? 'Done' : 'Downloads started');

/** `file` is the one being saved now, from 1. In the web the browser saves it, so only the download is named. */
export function savingText(file: number, total: number): string {
  return `${getDesktop() ? 'Saving' : 'Downloading'} ${file} / ${total}...`;
}

/** Progress callback of a batch: names the next file. */
export function reportSaving(setProgress: (text: string) => void) {
  return (done: number, total: number): void => {
    if (done < total) setProgress(savingText(done + 1, total));
  };
}
