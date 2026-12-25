import { useListState } from '../hooks/useListState';
import { useDeletionAnnouncement } from '../hooks/useUndoToast';
import { showListRow } from '../lib/listRows';
import { undoDeletionStep } from '../store/editStore';
import { useProject } from '../store/useProject';
import UndoToastBox from './UndoToastBox';

/**
 * The offer to undo the last deletion, floating over the work area 12 px above the zoom toolbar. It is rendered
 * once, outside the view switch, so it keeps its place and its timer when Screens and Canvas are switched.
 * A deleted custom page or picture is offered by the PDF dialog, where it was deleted.
 */
export default function UndoToast() {
  const { lastDeletion: record, dismissDeletion } = useProject();
  const lastDeletion = record?.kind === 'pages' || record?.kind === 'picture' ? null : record;
  const listState = useListState();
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
            onUndo={(keyboard) => undoDeletionStep(keyboard, lastDeletion.id)}
            onDismiss={() => dismissDeletion(lastDeletion.id)}
            onTimeout={() => dismissDeletion(lastDeletion.id)}
            onLostFocus={() => showListRow(null, listState.current, true)}
          />
        </div>
      )}
    </>
  );
}
