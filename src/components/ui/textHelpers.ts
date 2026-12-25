/** Small pure text helpers shared by the UI components. */
import type { WheelPlatform } from '../../lib/wheelInput';

/**
 * Result of an inline rename: the trimmed new name, or null when the draft is blank (restore the
 * original) or unchanged (nothing to commit).
 */
export function resolveRename(original: string, draft: string): string | null {
  const next = draft.trim();
  if (next === '' || next === original) return null;
  return next;
}

/** Displays a shortcut for the current platform: "Ctrl+D" becomes "Cmd+D" on macOS. */
export function formatShortcut(shortcut: string, mac: boolean): string {
  return mac ? shortcut.replace(/\bCtrl\b/g, 'Cmd').replace(/\bAlt\b/g, 'Option') : shortcut;
}

export function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform);
}

/** The system as far as its wheel events differ. */
export function getWheelPlatform(): WheelPlatform {
  if (isMacPlatform()) return 'mac';
  return typeof navigator !== 'undefined' && /linux/i.test(navigator.platform) ? 'linux' : 'windows';
}
