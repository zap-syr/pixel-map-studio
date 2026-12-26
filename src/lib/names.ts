/** "1 screen", "3 screens", "2 canvases": the count with the matching noun. */
export function formatCount(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "9,000,000": the same separators on every computer. */
export function formatInt(value: number): string {
  return String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Up to two decimals, with a point and without trailing zeros. */
export function formatDecimal(value: number): string {
  return String(+value.toFixed(2));
}

/** The start of the text that takes up to `maxBytes` of UTF-8, without half a character at the end. */
export function cutToBytes(text: string, maxBytes: number): string {
  let bytes = 0;
  let end = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (bytes > maxBytes) break;
    end += char.length;
  }
  return text.slice(0, end);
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
