/** How far a sidebar column was scrolled, and in which project (the epoch counts replaced projects). */
export interface SidebarScroll {
  epoch: number;
  top: number;
}

export const NO_SIDEBAR_SCROLL: SidebarScroll = { epoch: 0, top: 0 };

/** A replaced project starts at the top. */
export function getRestoredTop(stored: SidebarScroll, epoch: number): number {
  return stored.epoch === epoch ? stored.top : 0;
}
