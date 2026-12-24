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
 * True when the event is "Ctrl+<letter>" (Cmd on macOS), with Shift only when `shift` asks for it and no other
 * modifiers. The letter is matched by `key` (so Dvorak and Colemak follow the printed letter). Only when `key` is
 * not a Latin letter (a Cyrillic layout, for example) does the physical key (`code`) decide, so shortcuts still
 * work there.
 */
export function matchesModShortcut(e: ShortcutKeyEvent, letter: string, mac: boolean, shift = false): boolean {
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
  if (!mod || e.shiftKey !== shift || e.altKey) return false;
  const wanted = letter.toLowerCase();
  if (/^[a-z]$/i.test(e.key)) return e.key.toLowerCase() === wanted;
  return e.code === `Key${wanted.toUpperCase()}`;
}
