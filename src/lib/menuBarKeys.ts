/** Which button of the menu bar a key goes to (pure), as in the WAI-ARIA menubar pattern. */

export interface MenuBarKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
}

/**
 * The button that Left, Right, Home, End or a first letter goes to from the button `from`, null for every other
 * key. The ends wrap. Down and Up open the menu of a button, which the menu handles itself.
 */
export function menuBarTarget(e: MenuBarKey, labels: readonly string[], from: number): number | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const count = labels.length;
  if (count === 0) return null;
  if (e.key === 'ArrowRight') return (from + 1) % count;
  if (e.key === 'ArrowLeft') return (from - 1 + count) % count;
  if (e.key === 'Home') return 0;
  if (e.key === 'End') return count - 1;
  if (e.key.length !== 1 || e.key === ' ') return null;
  const letter = e.key.toLowerCase();
  for (let step = 1; step <= count; step++) {
    const i = (from + step) % count;
    if (labels[i]?.toLowerCase().startsWith(letter)) return i;
  }
  return null;
}
