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

/** Whether a list acts on this press: a held key must not delete or duplicate row after row. */
export const actsOnPress = (action: ListKeyAction, repeat: boolean): boolean =>
  !repeat || (action !== 'delete' && action !== 'duplicate');

/**
 * Duplicate or Select all pressed on the page itself, where no list or canvas took the key: they act as the items of
 * the Edit menu. Delete is not among them, so that a key on the page removes nothing.
 */
export function matchPageEditKey(e: ShortcutKeyEvent, mac: boolean): 'duplicate' | 'selectAll' | null {
  const action = getListKeyAction(e, mac);
  return action === 'duplicate' || action === 'selectAll' ? action : null;
}

/** Arrow keys, Delete and the shortcuts apply to a row (or its checkbox), not to the buttons next to it. */
export function isRowTarget(target: HTMLElement): boolean {
  return target.hasAttribute('data-row-main') || (target instanceof HTMLInputElement && target.type === 'checkbox');
}
