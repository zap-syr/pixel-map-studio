/**
 * Where a right click of the desktop app opens a menu: in a text field and on selected text, nowhere else. The main
 * process hears of a selection wherever the click was, so the page stops the others.
 */
import { isTextEntry } from './domFocus';

type Box = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

export function isWithin(rects: Iterable<Box>, x: number, y: number): boolean {
  for (const r of rects) {
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
  }
  return false;
}

/** A listener of `contextmenu`; a cancelled event never reaches the main process. */
export function stopStrayContextMenu(e: MouseEvent): void {
  if (e.target instanceof HTMLElement && isTextEntry(e.target)) return;
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) {
    for (let i = 0; i < selection.rangeCount; i++) {
      if (isWithin(selection.getRangeAt(i).getClientRects(), e.clientX, e.clientY)) return;
    }
  }
  e.preventDefault();
}
