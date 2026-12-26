// Which settings of the app the storage did not take the last time, so that the Settings window can say so in one
// place for all of its sections. Pure.
const failed = new Set<string>();
const listeners = new Set<() => void>();

/** Called by each writer of settings, under a key of its own, with the outcome of every write. */
export function reportSave(key: 'app' | 'density' | 'pdf' | 'presets', saved: boolean): void {
  if (saved === !failed.has(key)) return;
  if (saved) failed.delete(key);
  else failed.add(key);
  listeners.forEach((listener) => listener());
}

export const hasSaveFailure = (): boolean => failed.size > 0;

export function subscribeSaveFailures(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
