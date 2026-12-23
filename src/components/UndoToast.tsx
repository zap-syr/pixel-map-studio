import { useCallback, useEffect, useRef } from 'react';
import { useDeletionAnnouncement, useUndoShortcut } from '../hooks/useUndoToast';
import type { Deletion } from '../lib/deletion';
import { isModalOpen } from '../lib/domFocus';
import { findScreenRow, revealInList } from '../lib/listScroll';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import { useScreensUi } from '../store/useScreensUi';
import { useSurfaces } from '../store/useSurfaces';
import { useSurfacesUi } from '../store/useSurfacesUi';
import type { ScreenLayout } from '../types/screenGroup';
import UndoToastBox from './UndoToastBox';

type ListKind = 'screens' | 'canvases' | 'surfaces' | 'projectors';

/** The sidebar lists; only one is on screen at a time. */
const LIST_SELECTORS: Record<ListKind, string> = {
  screens: '[aria-label="Screens list"]',
  canvases: '[aria-label="Canvases list"]',
  surfaces: '[aria-label="Surfaces list"]',
  projectors: '[aria-label="Projectors list"]',
};

const LISTS_SELECTOR = Object.values(LIST_SELECTORS).join(', ');

interface ListState {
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
  if (deletion.kind !== 'canvas' && deletion.kind !== 'canvasItems') return null;
  const canvasId = deletion.kind === 'canvas' ? deletion.canvas.id : deletion.places[0]?.canvasId;
  return list.querySelector<HTMLElement>(`[data-canvas-id="${canvasId}"] [data-row-main]`);
}

/**
 * After an undo (`deletion`) or a keyboard dismiss (null): scrolls the restored row into view and focuses it
 * with `takeFocus`, in whichever list is on screen (that of the current view). When nothing in that list was
 * restored, the active row only stands in for a lost focus: the list does not scroll, and a focus that is
 * already on one of its rows stays there.
 */
function showListRow(deletion: Deletion | null, state: ListState, takeFocus: boolean) {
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

/**
 * The offer to undo the last deletion, floating over the work area 12 px above the zoom toolbar. It is rendered
 * once, outside the view switch, so it keeps its place and its timer when Screens and Canvas are switched.
 * A deleted custom page or picture is offered by the PDF dialog, where it was deleted.
 */
export default function UndoToast() {
  const { lastDeletion: record, undoDeletion, dismissDeletion } = useProject();
  const lastDeletion = record?.kind === 'pages' || record?.kind === 'picture' ? null : record;
  const { activePattern, screenGroups, screenOrder } = usePatterns();
  const { setSelection } = useScreensUi();
  const { check } = useCanvasUi();
  const { activeSurface } = useSurfaces();
  const { setSelection: setSurfaceSelection } = useSurfacesUi();

  // The state after the next render, for the row lookup that runs then
  const listState: ListState = {
    activeId: activePattern.id,
    layout: { groups: screenGroups, order: screenOrder },
    activeSurfaceId: activeSurface.id,
  };
  const latest = useRef(listState);
  useEffect(() => {
    latest.current = listState;
  });

  const undo = useCallback((keyboard: boolean) => {
    if (!lastDeletion) return;
    if (lastDeletion.kind === 'screens' && lastDeletion.listSelection) {
      const { selected, anchorId } = lastDeletion.listSelection;
      // Stored for the screen that is active after the undo, otherwise the list would drop it
      const activeId = lastDeletion.activeId ?? activePattern.id;
      if (selected.includes(activeId)) setSelection(selected, anchorId, activeId);
    }
    if (lastDeletion.kind === 'surfaces' && lastDeletion.listSelection) {
      const { selected, anchorId } = lastDeletion.listSelection;
      const activeId = lastDeletion.activeSurfaceId ?? activeSurface.id;
      if (selected.includes(activeId)) setSurfaceSelection(selected, anchorId, activeId);
    }
    if (lastDeletion.kind === 'canvas' && lastDeletion.checked) check(lastDeletion.canvas.id);

    /*
     * The restored row is scrolled into view. It takes the focus when the focus is in a list, so that the list
     * keys act on the highlighted row. With the keyboard it also takes it from the toast or the body; a pointer
     * user with no focus keeps none, so a following Delete cannot remove what has just come back.
     */
    const focus = document.activeElement;
    const takeFocus =
      focus instanceof HTMLElement &&
      (focus.closest(LISTS_SELECTOR) !== null ||
        (keyboard && (focus === document.body || focus.closest('[data-undo-toast]') !== null)));
    undoDeletion(lastDeletion.id);
    requestAnimationFrame(() => showListRow(lastDeletion, latest.current, takeFocus));
  }, [lastDeletion, activePattern.id, activeSurface.id, setSelection, setSurfaceSelection, check, undoDeletion]);

  useUndoShortcut(lastDeletion, undo, isModalOpen);
  const announcement = useDeletionAnnouncement(lastDeletion);

  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {lastDeletion && (
        // 88 px: the 28 px status bar, 12 px, the 36 px zoom toolbar and 12 px. Below menus (70) and modals (50).
        <div data-undo-toast="" className="pointer-events-none absolute inset-x-0 bottom-22 z-45 flex justify-center px-3">
          <UndoToastBox
            deletion={lastDeletion}
            onUndo={undo}
            onDismiss={() => dismissDeletion(lastDeletion.id)}
            onTimeout={() => dismissDeletion(lastDeletion.id)}
            onLostFocus={() => showListRow(null, latest.current, true)}
          />
        </div>
      )}
    </>
  );
}
