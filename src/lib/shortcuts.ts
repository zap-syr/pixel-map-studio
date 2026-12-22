// Global keyboard shortcut matching (pure, so it can be tested without a DOM).

export interface ShortcutKeyEvent {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/**
 * True when the event is "Ctrl+<letter>" (Cmd on macOS) with no other modifiers. The letter is matched by the
 * physical key (`code`) as well as by `key`, so shortcuts keep working on a non-Latin keyboard layout.
 */
export function matchesModShortcut(e: ShortcutKeyEvent, letter: string, mac: boolean): boolean {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.shiftKey || e.altKey) return false;
  const wanted = letter.toLowerCase();
  return e.key.toLowerCase() === wanted || e.code === `Key${wanted.toUpperCase()}`;
}
