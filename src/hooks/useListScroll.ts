import { useEffect, useRef, type RefObject, type UIEvent } from 'react';
import { revealInList } from '../lib/listScroll';

interface ListScrollOptions {
  listRef: RefObject<HTMLUListElement | null>;
  /** Null until the list was scrolled: there is nothing to restore then. */
  getScroll: () => number | null;
  setScroll: (top: number) => void;
  activeId: string;
  /** Attribute that holds the item id on a row, for example `data-screen-id`. */
  rowAttribute: string;
}

/**
 * Scroll of a sidebar list: put back where it was before a view switch, and moved to show an item that
 * becomes active (arrow keys, new items, duplicates). Returns the onScroll handler of the list.
 */
export function useListScroll({ listRef, getScroll, setScroll, activeId, rowAttribute }: ListScrollOptions) {
  useEffect(() => {
    const top = getScroll();
    if (top !== null && listRef.current) listRef.current.scrollTop = top;
  }, [listRef, getScroll]);

  // The item that was active when a restored position was applied: scrolling to it would undo the restore
  const restoredFor = useRef(getScroll() === null ? null : activeId);

  useEffect(() => {
    if (restoredFor.current === activeId) return;
    restoredFor.current = null;
    const list = listRef.current;
    if (list) revealInList(list, list.querySelector(`[${rowAttribute}="${activeId}"]`));
  }, [listRef, activeId, rowAttribute]);

  return (e: UIEvent<HTMLUListElement>) => setScroll(e.currentTarget.scrollTop);
}
