import { useSyncExternalStore } from 'react';

/**
 * State of the canvas PNG exports (single and batch). It lives at module level, outside React, so a running
 * export survives the Canvas sidebar unmounting (switching to Screens and back) and a second export cannot
 * start while one is running.
 */
export type CanvasExportJob = 'single' | 'batch';

export interface CanvasExportState {
  job: CanvasExportJob | null;
  /** Progress or summary text of a batch ("Saving 2 / 3...", then "Done" for a moment). */
  progress: string | null;
  /** Error of the last export; stays until it is dismissed or the next one starts. */
  error: string | null;
}

/** How long the "Done" text stays after a successful batch. */
export const DONE_VISIBLE_MS = 2000;

const IDLE: CanvasExportState = { job: null, progress: null, error: null };

let state: CanvasExportState = IDLE;
let doneTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setState(next: CanvasExportState): void {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getCanvasExportState(): CanvasExportState {
  return state;
}

export function useCanvasExportState(): CanvasExportState {
  return useSyncExternalStore(subscribe, getCanvasExportState, getCanvasExportState);
}

/** Clears the error of the last export; a running export is not touched. */
export function dismissCanvasExportError(): void {
  if (state.error !== null) setState({ ...state, error: null });
}

/**
 * Runs an export job unless another one is running (then it returns false). `work` gets a function to report
 * progress text; the first progress text should be set right away, before the first file is rendered.
 */
export async function runCanvasExport(
  job: CanvasExportJob,
  work: (setProgress: (text: string) => void) => Promise<void>,
): Promise<boolean> {
  if (state.job !== null) return false;
  clearTimeout(doneTimer);
  setState({ job, progress: null, error: null });
  try {
    await work((text) => setState({ ...state, progress: text }));
    if (job === 'batch') {
      setState({ job: null, progress: 'Done', error: null });
      doneTimer = setTimeout(() => {
        if (state.job === null && state.progress === 'Done') setState({ ...state, progress: null });
      }, DONE_VISIBLE_MS);
    } else {
      setState(IDLE);
    }
  } catch (err) {
    setState({ job: null, progress: null, error: err instanceof Error ? err.message : 'Export failed' });
  }
  return true;
}
