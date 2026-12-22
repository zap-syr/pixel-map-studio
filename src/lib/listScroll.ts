/**
 * How much to add to a list's scrollTop so that a row is fully visible, moving as little as possible
 * (like scrollIntoView with block "nearest", but for one container only). 0 when it is visible already.
 */
export function getScrollIntoList(
  list: { top: number; bottom: number },
  row: { top: number; bottom: number },
): number {
  if (row.top < list.top) return row.top - list.top;
  if (row.bottom > list.bottom) return row.bottom - list.bottom;
  return 0;
}
