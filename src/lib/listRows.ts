/** The row of the sidebar list that gets the focus after an undo. */
import type { ScreenLayout } from '../types/screenGroup';
import type { Deletion } from './deletion';
import { findScreenRow, revealInList } from './listScroll';

type ListKind = 'screens' | 'canvases' | 'outputMaps' | 'surfaces' | 'projectors';

/** The sidebar lists; only one is on screen at a time. */
const LIST_SELECTORS: Record<ListKind, string> = {
  screens: '[aria-label="Screens list"]',
  canvases: '[aria-label="Canvases list"]',
  outputMaps: '[aria-label="Output maps list"]',
  surfaces: '[aria-label="Surfaces list"]',
  projectors: '[aria-label="Projectors list"]',
};

export const LISTS_SELECTOR = Object.values(LIST_SELECTORS).join(', ');

export interface ListState {
  layout: ScreenLayout;
  activeId: string;
  activeSurfaceId: string;
}

/** The row of what an undo brought back into this list; null when it restored nothing that the list shows. */
function findRestoredRow(list: HTMLElement, kind: ListKind, deletion: Deletion, state: ListState) {
  const { layout, activeId, activeSurfaceId } = state;
  // In the Projectors list a restored surface is the header of its group
  if (kind === 'surfaces' || kind === 'projectors') {
    if (deletion.kind !== 'surfaces') return null;
    const surface = deletion.surfaces.find((s) => s.id === activeSurfaceId) ?? deletion.surfaces[0];
    return surface ? list.querySelector<HTMLElement>(`[data-surface-id="${surface.id}"] [data-row-main]`) : null;
  }
  if (kind === 'screens') {
    if (deletion.kind !== 'screens') return null;
    // The active screen when it is among the restored ones, else the first of them in list order
    const screen = deletion.screens.find((p) => p.id === activeId) ?? deletion.screens[0];
    return screen ? findScreenRow(list, layout, screen.id) : null;
  }
  if (kind === 'outputMaps') {
    let mapId: string;
    if (deletion.kind === 'outputMap') mapId = deletion.map.id;
    else if (deletion.kind === 'output' || deletion.kind === 'slices') mapId = deletion.mapId;
    else return null;
    return list.querySelector<HTMLElement>(`[data-output-map-id="${mapId}"] [data-row-main]`);
  }
  if (deletion.kind !== 'canvas' && deletion.kind !== 'canvasItems') return null;
  const canvasId = deletion.kind === 'canvas' ? deletion.canvas.id : deletion.canvasId;
  return list.querySelector<HTMLElement>(`[data-canvas-id="${canvasId}"] [data-row-main]`);
}

/**
 * After an undo (`deletion`) or a keyboard dismiss (null): scrolls the restored row into view and focuses it
 * with `takeFocus`, in whichever list is on screen (that of the current view). When nothing in that list was
 * restored, the active row only stands in for a lost focus: the list does not scroll, and a focus that is
 * already on one of its rows stays there.
 */
export function showListRow(deletion: Deletion | null, state: ListState, takeFocus: boolean): void {
  const kind = (Object.keys(LIST_SELECTORS) as ListKind[]).find((k) => document.querySelector(LIST_SELECTORS[k]));
  const list = kind && document.querySelector<HTMLElement>(LIST_SELECTORS[kind]);
  if (!kind || !list) return;
  const restored = deletion && findRestoredRow(list, kind, deletion, state);
  const row =
    restored ??
    (kind === 'screens'
      ? findScreenRow(list, state.layout, state.activeId)
      : list.querySelector<HTMLElement>('[aria-current="true"][data-row-main]'));
  if (!row) return;
  const standIn = deletion !== null && !restored;
  if (takeFocus && !(standIn && list.contains(document.activeElement))) row.focus({ preventScroll: true });
  if (!standIn) revealInList(list, row);
}
