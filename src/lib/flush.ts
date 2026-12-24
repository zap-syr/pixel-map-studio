/**
 * What is saved with a delay registers here, so it can be stored at once before the page or the desktop window
 * goes away.
 */
type Flusher = () => void | Promise<void>;

const flushers = new Set<Flusher>();

/** Returns the function that removes the flusher again. */
export function onFlush(flusher: Flusher): () => void {
  flushers.add(flusher);
  return () => {
    flushers.delete(flusher);
  };
}

/** Runs every flusher; one that fails does not stop the others. */
export async function flushAll(): Promise<void> {
  await Promise.allSettled([...flushers].map(async (flusher) => flusher()));
}
