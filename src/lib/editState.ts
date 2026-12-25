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
  /** "Delete" takes the selected slices out of their outputs and keeps the screens. */
  output?: boolean;
  /** "Delete" takes the picked chain (data) or circuit (power) off its screen. */
  chain?: boolean;
  circuit?: boolean;
}

export interface EditFacts {
  /** A text field has the focus: the menu acts on its text. */
  text: boolean;
  /** Something was typed into that field: only then are undo and redo its own too. */
  typed: boolean;
  /** Text of the page outside a field is selected. */
  selection: boolean;
  /** The PDF dialog is in front, or another dialog or question. */
  dialog: 'none' | 'pdf' | 'other';
  /** A drag or a paint stroke is going on. */
  gesture: boolean;
  undoStep: Step | null;
  redoStep: Step | null;
  target: EditTarget | null;
}

export type EditState = Record<EditCommandId, boolean>;

export function getEditState({ text, typed, selection, dialog, gesture, undoStep, redoStep, target }: EditFacts): EditState {
  // In the PDF dialog only what was made there: nothing changes behind it
  const step = (s: Step | null) =>
    !gesture && s !== null && (dialog === 'none' || (dialog === 'pdf' && s.place?.pdf === true));
  const history = { undo: step(undoStep), redo: step(redoStep) };
  if (text) {
    const own = typed ? { undo: true, redo: true } : history;
    return { ...own, cut: true, copy: true, paste: true, duplicate: false, delete: true, selectAll: true };
  }
  const act = (run: (() => void) | null | undefined) => !gesture && dialog === 'none' && Boolean(run);
  return {
    ...history,
    cut: false,
    copy: selection,
    paste: false,
    duplicate: act(target?.duplicate),
    delete: act(target?.delete),
    selectAll: act(target?.selectAll),
  };
}
