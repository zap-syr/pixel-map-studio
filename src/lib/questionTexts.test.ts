import { describe, expect, it } from 'vitest';
import { fileQuestionText, replaceText, saveChangesText } from './questionTexts';

describe('saveChangesText', () => {
  it('names the project and says more when its file cannot be read', () => {
    expect(saveChangesText('Tour')).toBe('"Tour" has unsaved changes. They will be lost if you do not save them.');
    expect(saveChangesText('Tour', true)).toContain('the whole project may be lost');
  });
});

describe('fileQuestionText', () => {
  it('carries the reason of a file that could not be written', () => {
    const problem = '"a.smstudio" could not be written (no permission).';
    expect(fileQuestionText({ kind: 'unwritable', name: 'a.smstudio', problem })).toContain(problem);
  });
});

describe('replaceText', () => {
  it('counts the files', () => {
    expect(replaceText(1).text).toBe('This folder already has one of the files. Replace it?');
    expect(replaceText(3)).toEqual({
      title: 'Replace the files?',
      text: 'This folder already has 3 of the files. Replace them?',
    });
  });
});
