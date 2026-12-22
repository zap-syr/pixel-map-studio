/** "1 screen", "3 screens", "2 canvases": the count with the matching noun. */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "a", "a and b", "a, b and c". */
export function joinList(parts: readonly string[]): string {
  if (parts.length < 2) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;
}

/**
 * "{prefix} N" with the smallest N from 1 that is not used yet, so names do not repeat after deletions. Letter
 * case is ignored: "screen 8" and "SCREEN 8" would export to the same file on Windows and macOS.
 */
export function nextNumberedName(prefix: string, taken: readonly string[]): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  let n = 1;
  while (used.has(`${prefix} ${n}`.toLowerCase())) n++;
  return `${prefix} ${n}`;
}
