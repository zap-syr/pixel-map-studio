// Keys that act on a focused row of a sidebar list (pure, shared by the screens and surfaces lists).
import { matchesModShortcut, type ShortcutKeyEvent } from './shortcuts';

export type ListKeyAction = 'previous' | 'next' | 'delete' | 'duplicate' | 'selectAll' | 'collapse';

export function getListKeyAction(e: ShortcutKeyEvent, mac: boolean): ListKeyAction | null {
  if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return e.key === 'ArrowDown' ? 'next' : 'previous';
  }
  if (e.key === 'Delete' || e.key === 'Backspace') return 'delete';
  if (matchesModShortcut(e, 'd', mac)) return 'duplicate';
  if (matchesModShortcut(e, 'a', mac)) return 'selectAll';
  return e.key === 'Escape' ? 'collapse' : null;
}

/** Arrow keys, Delete and the shortcuts apply to a row (or its checkbox), not to the buttons next to it. */
export function isRowTarget(target: HTMLElement): boolean {
  return target.hasAttribute('data-row-main') || (target instanceof HTMLInputElement && target.type === 'checkbox');
}
