/** Which commands of the Edit menu can act at the moment (pure). */
import type { EditCommandId } from './appCommands';
import type { Step } from './history';

/** What the current list or canvas can do; a missing command is one it cannot do now. */
export interface EditTarget {
  duplicate?: (() => void) | null;
  delete?: (() => void) | null;
  selectAll?: (() => void) | null;
  /** "Delete" takes screens off a canvas and keeps them in the project. */
  canvas?: boolean;
}

export interface EditFacts {
  /** A text field has the focus: the menu acts on its text. */
  text: boolean;
  /** The PDF dialog is in front, or another dialog or question. */
  dialog: 'none' | 'pdf' | 'other';
  /** A drag or a paint stroke is going on. */
  gesture: boolean;
  undoStep: Step | null;
  redoStep: Step | null;
  target: EditTarget | null;
}

export type EditState = Record<EditCommandId, boolean>;

export function getEditState({ text, dialog, gesture, undoStep, redoStep, target }: EditFacts): EditState {
  if (text) {
    return { undo: true, redo: true, cut: true, copy: true, paste: true, duplicate: false, delete: true, selectAll: true };
  }
  // In the PDF dialog only what was made there: nothing changes behind it
  const step = (s: Step | null) =>
    !gesture && s !== null && (dialog === 'none' || (dialog === 'pdf' && s.place?.pdf === true));
  const act = (run: (() => void) | null | undefined) => !gesture && dialog === 'none' && Boolean(run);
  return {
    undo: step(undoStep),
    redo: step(redoStep),
    cut: false,
    copy: false,
    paste: false,
    duplicate: act(target?.duplicate),
    delete: act(target?.delete),
    selectAll: act(target?.selectAll),
  };
}
