import type { KeyboardEvent } from 'react';
import { isTextEntry } from '../lib/domFocus';
import { actsOnPress, getListKeyAction, isRowTarget } from '../lib/listKeys';
import { revealInList } from '../lib/listScroll';
import { isMacPlatform } from './ui/textHelpers';

/**
 * Del on a focused row of a list removes its item, as in the Screens list and as the Edit menu says there.
 * `remove` is null when the item cannot be removed. The key is taken either way, so that the canvas or stage does
 * not delete its own selection instead.
 */
export function handleRowDelete(
  e: KeyboardEvent<HTMLUListElement>,
  attribute: string,
  remove: ((id: string) => void) | null,
): void {
  const list = e.currentTarget;
  const target = e.target as HTMLElement;
  // Portals (menus) bubble through React; only keys pressed on a row of the list are ours
  if (!list.contains(target) || e.defaultPrevented || isTextEntry(target) || !isRowTarget(target)) return;
  const id = target.closest(`[${attribute}]`)?.getAttribute(attribute);
  if (!id || getListKeyAction(e, isMacPlatform()) !== 'delete') return;
  e.preventDefault();
  if (!remove || !actsOnPress('delete', e.repeat)) return;
  remove(id);
  // The row that had the focus is gone: the new active one takes it
  requestAnimationFrame(() => {
    const row = list.querySelector<HTMLElement>('[aria-current="true"][data-row-main]');
    row?.focus({ preventScroll: true });
    if (row) revealInList(list, row);
  });
}
