/** The questions about unsaved changes and about the file of the project. */
import { useRef } from 'react';
import { FILE_QUESTION_TITLE, fileQuestionText, saveChangesText } from '../lib/questionTexts';
import type { FileAnswer, FileQuestion } from '../types/desktop';
import Button from './ui/Button';
import Dialog from './ui/Dialog';

interface SaveChangesDialogProps {
  name: string;
  lost?: boolean;
  /** Save was pressed and is at work. */
  saving: boolean;
  onTop?: boolean;
  onSave: () => void;
  onDontSave: () => void;
  onCancel: () => void;
}

/** Before New, Open and, in the desktop app, closing the window. */
export function SaveChangesDialog({ name, lost, saving, onTop, onSave, onDontSave, onCancel }: SaveChangesDialogProps) {
  const saveRef = useRef<HTMLButtonElement | null>(null);
  return (
    <Dialog
      title="Save changes?"
      description={saveChangesText(name, lost)}
      onEnter={onSave}
      onCancel={onCancel}
      initialFocusRef={saveRef}
      onTop={onTop}
    >
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button onClick={onDontSave} disabled={saving}>
          Don't save
        </Button>
        <Button ref={saveRef} variant="primary" loading={saving} onClick={onSave}>
          Save
        </Button>
      </div>
    </Dialog>
  );
}

interface FileQuestionDialogProps {
  question: FileQuestion;
  onTop?: boolean;
  onAnswer: (answer: FileAnswer) => void;
}

export function FileQuestionDialog({ question, onTop, onAnswer }: FileQuestionDialogProps) {
  const primaryRef = useRef<HTMLButtonElement | null>(null);
  return (
    <Dialog
      title={FILE_QUESTION_TITLE[question.kind]}
      description={fileQuestionText(question)}
      onCancel={() => onAnswer('cancel')}
      onEnter={() => onAnswer('saveAs')}
      initialFocusRef={primaryRef}
      onTop={onTop}
    >
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={() => onAnswer('cancel')}>Cancel</Button>
        {(question.kind === 'changed' || question.kind === 'incomplete') && (
          <Button onClick={() => onAnswer('overwrite')}>Overwrite</Button>
        )}
        <Button ref={primaryRef} variant="primary" onClick={() => onAnswer('saveAs')}>
          Save as...
        </Button>
      </div>
    </Dialog>
  );
}
