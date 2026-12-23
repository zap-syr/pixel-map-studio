import { useCallback, useEffect, useRef } from 'react';
import { useDeletionAnnouncement, useUndoShortcut } from '../../hooks/useUndoToast';
import { getUndoBlock, type Deletion } from '../../lib/deletion';
import { usePages } from '../../store/usePages';
import { useProject } from '../../store/useProject';
import UndoToastBox from '../UndoToastBox';

/** The deletions made in the PDF dialog. */
export type DialogDeletion = Extract<Deletion, { kind: 'pages' | 'picture' }>;

interface PdfPagesUndoProps {
  /** Puts the focus on what an undo brought back, or without a deletion on what stands in for a lost focus. */
  onFocus: (deletion: DialogDeletion | null) => void;
  /** There is no room for what was removed: the message says why. */
  onBlocked: (message: string) => void;
}

/**
 * The offer to undo the deletion of a custom page or of a picture, floating over the bottom of the preview:
 * nothing moves and the footer stays free. It ends with the dialog.
 */
export default function PdfPagesUndo({ onFocus, onBlocked }: PdfPagesUndoProps) {
  const { lastDeletion, undoDeletion, dismissDeletion } = useProject();
  const { cover, customPages } = usePages();
  const deletion = lastDeletion?.kind === 'pages' || lastDeletion?.kind === 'picture' ? lastDeletion : null;

  const undo = useCallback(
    (keyboard: boolean) => {
      if (!deletion) return;
      const block = getUndoBlock({ cover, customPages }, deletion);
      if (block) {
        onBlocked(block);
        return;
      }
      undoDeletion(deletion.id);
      if (keyboard) requestAnimationFrame(() => onFocus(deletion));
    },
    [deletion, cover, customPages, undoDeletion, onFocus, onBlocked],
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
            onLostFocus={() => onFocus(null)}
          />
        </div>
      )}
    </>
  );
}
