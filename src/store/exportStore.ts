import { useSyncExternalStore } from 'react';
import { doneText } from '../lib/exportProgress';

/**
 * State of the PNG exports of one view (single and batch). It lives outside React, so a running export
 * survives its sidebar unmounting (switching views and back) and a second export cannot start meanwhile.
 */
export type ExportJob = 'single' | 'batch';

export interface ExportState {
  job: ExportJob | null;
  /** Progress or summary text of a batch ("Saving 2 / 3...", then `doneText()` for a moment). */
  progress: string | null;
  /** Error of the last export; stays until it is dismissed or the next one starts. */
  error: string | null;
  /** Button label of the running job, so it does not follow the list while the job runs. */
  label?: string;
}

/** How long the closing text stays after a successful batch. */
export const DONE_VISIBLE_MS = 2000;

const IDLE: ExportState = { job: null, progress: null, error: null };

export function createExportStore() {
  let state: ExportState = IDLE;
  let doneTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const setState = (next: ExportState): void => {
    state = next;
    listeners.forEach((l) => l());
  };
  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const getState = (): ExportState => state;

  return {
    getState,
    useState: (): ExportState => useSyncExternalStore(subscribe, getState, getState),
    /** Clears the error of the last export; a running export is not touched. */
    dismissError(): void {
      if (state.error !== null) setState({ ...state, error: null });
    },
    /**
     * Runs an export job unless another one is running (then it returns false). `work` gets a function to report
     * progress text; the first progress text should be set right away, before the first file is rendered.
     */
    async run(
      job: ExportJob,
      // A result of false means the user cancelled: nothing was saved, so nothing is reported
      work: (setProgress: (text: string) => void) => Promise<unknown>,
      label?: string,
    ): Promise<boolean> {
      if (state.job !== null) return false;
      clearTimeout(doneTimer);
      setState({ job, progress: null, error: null, label });
      try {
        const result = await work((text) => setState({ ...state, progress: text }));
        if (job === 'batch' && result !== false) {
          const done = doneText();
          setState({ job: null, progress: done, error: null });
          doneTimer = setTimeout(() => {
            if (state.job === null && state.progress === done) setState({ ...state, progress: null });
          }, DONE_VISIBLE_MS);
        } else {
          setState(IDLE);
        }
      } catch (err) {
        setState({ job: null, progress: null, error: err instanceof Error ? err.message : 'Export failed' });
      }
      return true;
    },
  };
}
