import type { MouseEvent } from 'react';
import { isTextEntry } from '../../lib/domFocus';

/** Right click on a list row opens its "..." menu; `rowSelector` finds the element that holds the row. */
export function openRowMenu(e: MouseEvent<HTMLElement>, rowSelector: string): void {
  const target = e.target as HTMLElement;
  const trigger = target.closest(rowSelector)?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
  // The rename field keeps the menu of the browser (copy, paste)
  if (!trigger || isTextEntry(target)) return;
  e.preventDefault();
  if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
}
