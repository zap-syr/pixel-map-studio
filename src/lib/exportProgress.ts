/** Progress texts of the exports, shared by the sidebars. */

export const RENDERING = 'Rendering...';

/** `file` is the one being saved now, from 1. */
export function savingText(file: number, total: number): string {
  return `Saving ${file} / ${total}...`;
}

/** Progress callback of a batch: names the next file. */
export function reportSaving(setProgress: (text: string) => void) {
  return (done: number, total: number): void => {
    if (done < total) setProgress(savingText(done + 1, total));
  };
}
