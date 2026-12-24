/** The texts of the questions about the project, its file and the files of an export (pure). */
import type { FileQuestion } from '../types/desktop';
import { formatCount } from './names';

/** `lost`: the file of the project cannot be read, so not saving loses all of it. */
export function saveChangesText(name: string, lost = false): string {
  const after = lost
    ? 'The file of this project could not be read. If you do not save, the whole project may be lost, not only the last changes.'
    : 'They will be lost if you do not save them.';
  return `"${name}" has unsaved changes. ${after}`;
}

export const FILE_QUESTION_TITLE: Record<FileQuestion['kind'], string> = {
  changed: 'Overwrite the file?',
  missing: 'File not found',
  unwritable: 'File not saved',
  unreadable: 'File not saved',
  incomplete: 'Pictures are missing',
};

export function fileQuestionText(question: FileQuestion): string {
  const name = `"${question.name}"`;
  if (question.kind === 'changed') {
    return `${name} was changed outside this window since it was opened or saved here. Overwriting it loses those changes.`;
  }
  if (question.kind === 'missing') return `${name} is no longer there. It was moved, renamed or deleted.`;
  if (question.kind === 'unreadable') {
    return `${name} cannot be read, so it was not written. It may be locked, damaged or without permission.`;
  }
  if (question.kind === 'incomplete') {
    const one = question.count === 1;
    return `${formatCount(question.count, 'picture')} ${one ? 'is' : 'are'} missing from the project. Overwriting ${name} saves it without ${one ? 'it' : 'them'}, and what the file still holds is lost.`;
  }
  return `${name} could not be written. ${question.problem}`;
}

export function replaceText(count: number): { title: string; text: string } {
  return count === 1
    ? { title: 'Replace the file?', text: 'This folder already has one of the files. Replace it?' }
    : { title: 'Replace the files?', text: `This folder already has ${count} of the files. Replace them?` };
}
