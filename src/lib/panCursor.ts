/**
 * The cursor of a middle button pan. It is set for the whole page (see index.css): the pan goes on over elements
 * with a cursor of their own, such as a screen on the Konva stage, the toolbar or the sidebar.
 */
export function setPanCursor(panning: boolean): void {
  document.documentElement.toggleAttribute('data-panning', panning);
}
