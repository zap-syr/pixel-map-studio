import { useEffect, useRef } from 'react';
import { useDeletionAnnouncement } from '../../hooks/useUndoToast';
import type { Deletion } from '../../lib/deletion';
import { onDeletionUndone, undoDeletionStep } from '../../store/editStore';
import { useProject } from '../../store/useProject';
import UndoToastBox from '../UndoToastBox';

/** The deletions made in the PDF dialog. */
export type DialogDeletion = Extract<Deletion, { kind: 'pages' | 'picture' }>;

const isDialogDeletion = (deletion: Deletion | null): deletion is DialogDeletion =>
  deletion?.kind === 'pages' || deletion?.kind === 'picture';

interface PdfPagesUndoProps {
  /** Puts the focus on what an undo brought back, or without a deletion on what stands in for a lost focus. */
  onFocus: (deletion: DialogDeletion | null) => void;
}

/**
 * The offer to undo the deletion of a custom page or of a picture, floating over the bottom of the preview:
 * nothing moves and the footer stays free. It ends with the dialog.
 */
export default function PdfPagesUndo({ onFocus }: PdfPagesUndoProps) {
  const { lastDeletion, dismissDeletion } = useProject();
  const deletion = isDialogDeletion(lastDeletion) ? lastDeletion : null;
  const announcement = useDeletionAnnouncement(deletion);

  // The listener stays for the life of the dialog and calls the handler of the last render
  const focus = useRef(onFocus);
  useEffect(() => {
    focus.current = onFocus;
  });
  useEffect(
    () =>
      onDeletionUndone((undone, keyboard) => {
        if (keyboard && isDialogDeletion(undone)) focus.current(undone);
      }),
    [],
  );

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
            onUndo={(keyboard) => undoDeletionStep(keyboard, deletion.id)}
            onDismiss={() => dismissDeletion(deletion.id)}
            onTimeout={() => dismissDeletion(deletion.id)}
            onLostFocus={() => onFocus(null)}
          />
        </div>
      )}
    </>
  );
}
