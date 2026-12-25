/**
 * Undo and redo for the Edit menu, the keys and the toast: the view goes to where the change was made, and what a
 * deletion had selected is selected again. Rendered once; it draws nothing.
 */
import { useEffect } from 'react';
import { useListState } from '../hooks/useListState';
import { matchHistoryShortcut } from '../lib/appCommands';
import { isTextEntry, ownsEditKeys, selectsPageBehindDialog } from '../lib/domFocus';
import { matchPageEditKey } from '../lib/listKeys';
import { LISTS_SELECTOR, showListRow } from '../lib/listRows';
import { claimEditKey, deletionUndone, runEditFrom, setEditHistory } from '../store/editStore';
import { isTyped } from '../store/historyStamp';
import { showPlace } from '../store/placeStore';
import { useCanvasUi } from '../store/useCanvasUi';
import { useOutputsUi } from '../store/useOutputsUi';
import { useProject } from '../store/useProject';
import { useScreensUi } from '../store/useScreensUi';
import { useSurfacesUi } from '../store/useSurfacesUi';
import { isMacPlatform } from './ui/textHelpers';

export default function EditController() {
  const { undoStep, redoStep, undo, redo } = useProject();
  const { setSelection } = useScreensUi();
  const { check } = useCanvasUi();
  const { check: checkOutputMap } = useOutputsUi();
  const { setSelection: setSurfaceSelection } = useSurfacesUi();
  const listState = useListState();

  useEffect(() => {
    setEditHistory({
      undoStep,
      redoStep,
      undo: (keyboard, deletionId) => {
        if (!undoStep || (deletionId !== undefined && undoStep.deletion?.id !== deletionId)) return;
        if (undoStep.place) showPlace(undoStep.place);
        const { deletion, before } = undoStep;
        if (!deletion) {
          undo();
          return;
        }
        // Stored for what is active after the undo, otherwise the list would drop it
        if (deletion.kind === 'screens' && deletion.listSelection) {
          const { selected, anchorId } = deletion.listSelection;
          if (selected.includes(before.activeId)) setSelection(selected, anchorId, before.activeId);
        }
        if (deletion.kind === 'surfaces' && deletion.listSelection) {
          const { selected, anchorId } = deletion.listSelection;
          if (selected.includes(before.activeSurfaceId)) setSurfaceSelection(selected, anchorId, before.activeSurfaceId);
        }
        if (deletion.kind === 'canvas' && deletion.checked) check(deletion.canvas.id);
        if (deletion.kind === 'outputMap' && deletion.checked) checkOutputMap(deletion.map.id);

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
        undo(deletionId);
        requestAnimationFrame(() => {
          showListRow(deletion, listState.current, takeFocus);
          deletionUndone(deletion, keyboard);
        });
      },
      redo: () => {
        if (!redoStep) return;
        if (redoStep.place) showPlace(redoStep.place);
        redo();
      },
    });
  }, [undoStep, redoStep, undo, redo, setSelection, setSurfaceSelection, check, checkOutputMap, listState]);
  useEffect(() => () => setEditHistory(null), []);

  useEffect(() => {
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      const action = matchPageEditKey(e, mac);
      if (e.defaultPrevented) {
        // A list or canvas has run its key: the system menu of macOS must not run it a second time
        if (action) claimEditKey(action);
        return;
      }
      const command = matchHistoryShortcut(e, mac);
      if (command) {
        // A field keeps its own undo for what was typed into it
        if (isTyped() && e.target instanceof HTMLElement && isTextEntry(e.target)) return;
        // Also when there is nothing to do: the browser's own undo could reach a field from here
        e.preventDefault();
        runEditFrom('key', command);
      } else if (action && !ownsEditKeys(e.target)) {
        // The page takes them: the browser would select the whole page or bookmark it
        e.preventDefault();
        if (!e.repeat) runEditFrom('key', action);
      } else if (action === 'selectAll' && selectsPageBehindDialog(e.target)) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return null;
}
