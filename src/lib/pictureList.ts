/**
 * Operations on a list of uploaded pictures (pure). Apart from the loading code, so that the reducer does not
 * pull it into the initial bundle.
 */
export function addPictures<T>(list: readonly T[], added: readonly T[], max: number): T[] {
  return [...list, ...added.slice(0, Math.max(0, max - list.length))];
}

export function removePicture<T extends { id: string }>(list: readonly T[], id: string): T[] {
  return list.filter((p) => p.id !== id);
}

/** Swaps the picture with its neighbor; nothing happens at either end. */
export function movePicture<T extends { id: string }>(list: readonly T[], id: string, step: -1 | 1): T[] {
  const from = list.findIndex((p) => p.id === id);
  const next = [...list];
  const a = next[from];
  const b = next[from + step];
  if (a && b) {
    next[from] = b;
    next[from + step] = a;
  }
  return next;
}

/** A replaced picture keeps its place. */
export function replacePicture<T extends { id: string }>(list: readonly T[], id: string, picture: T): T[] {
  return list.map((p) => (p.id === id ? picture : p));
}
