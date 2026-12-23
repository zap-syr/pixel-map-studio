import { useCallback, useEffect, useRef } from 'react';
import { useDeletionAnnouncement, useUndoShortcut } from '../../hooks/useUndoToast';
import { useProject } from '../../store/useProject';
import UndoToastBox from '../UndoToastBox';

interface PdfPagesUndoProps {
  /** Puts the focus on the row of a page, or on what stands in for it. */
  onFocusPage: (pageId: string | null) => void;
}

/**
 * The offer to undo the deletion of a custom page, floating over the bottom of the preview: nothing moves and the
 * footer stays free. It ends with the dialog.
 */
export default function PdfPagesUndo({ onFocusPage }: PdfPagesUndoProps) {
  const { lastDeletion, undoDeletion, dismissDeletion } = useProject();
  const deletion = lastDeletion?.kind === 'pages' ? lastDeletion : null;

  const undo = useCallback(
    (keyboard: boolean) => {
      if (!deletion) return;
      undoDeletion(deletion.id);
      if (keyboard) requestAnimationFrame(() => onFocusPage(deletion.pageIds[0] ?? null));
    },
    [deletion, undoDeletion, onFocusPage],
  );
  useUndoShortcut(deletion, undo);
  const announcement = useDeletionAnnouncement(deletion);

  const leaving = useRef(() => {});
  useEffect(() => {
    leaving.current = () => {
      if (deletion) dismissDeletion(deletion.id);
    };
  });
  useEffect(() => () => leaving.current(), []);

  return (
    <>
      <p role="status" className="sr-only">
        {announcement}
      </p>
      {deletion && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3">
          <UndoToastBox
            deletion={deletion}
            onUndo={undo}
            onDismiss={() => dismissDeletion(deletion.id)}
            onTimeout={() => dismissDeletion(deletion.id)}
            onLostFocus={() => onFocusPage(null)}
          />
        </div>
      )}
    </>
  );
}
