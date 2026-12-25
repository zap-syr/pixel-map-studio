import { describe, expect, it } from 'vitest';
import { getEditState, type EditFacts } from './editState';
import type { Step } from './history';

const step = (pdf: boolean) => ({ place: { pdf } }) as Step;
const run = () => {};

const facts = (extra: Partial<EditFacts> = {}): EditFacts => ({
  text: false,
  typed: false,
  selection: false,
  dialog: 'none',
  gesture: false,
  undoStep: step(false),
  redoStep: step(false),
  target: { duplicate: run, delete: run, selectAll: run },
  ...extra,
});

const enabled = (extra: Partial<EditFacts> = {}) =>
  Object.entries(getEditState(facts(extra)))
    .filter(([, on]) => on)
    .map(([id]) => id);

describe('what Edit can do', () => {
  it('acts on the history and the list or canvas, with no Cut, Copy and Paste', () => {
    expect(enabled()).toEqual(['undo', 'redo', 'duplicate', 'delete', 'selectAll']);
    expect(enabled({ undoStep: null, redoStep: null, target: { delete: run } })).toEqual(['delete']);
    expect(enabled({ target: null, redoStep: null })).toEqual(['undo']);
  });

  it('acts on the text of a focused field, where nothing is duplicated', () => {
    const all = ['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll'];
    expect(enabled({ text: true, typed: true, dialog: 'other', undoStep: null, target: null })).toEqual(all);
  });

  it('gives undo and redo of a field nothing was typed into to the project', () => {
    const text = ['cut', 'copy', 'paste', 'delete', 'selectAll'];
    expect(enabled({ text: true })).toEqual(['undo', 'redo', ...text]);
    expect(enabled({ text: true, redoStep: null })).toEqual(['undo', ...text]);
    expect(enabled({ text: true, dialog: 'other' })).toEqual(text);
  });

  it('copies selected text of the page', () => {
    expect(enabled({ selection: true, target: null, undoStep: null, redoStep: null })).toEqual(['copy']);
  });

  it('waits for the end of a gesture', () => {
    expect(enabled({ gesture: true })).toEqual([]);
  });

  it('is blocked by a dialog or question', () => {
    expect(enabled({ dialog: 'other' })).toEqual([]);
  });

  it('takes back in the PDF dialog only what was made there', () => {
    expect(enabled({ dialog: 'pdf' })).toEqual([]);
    expect(enabled({ dialog: 'pdf', undoStep: step(true) })).toEqual(['undo']);
    // From outside an undo opens the dialog again
    expect(enabled({ undoStep: step(true), redoStep: null, target: null })).toEqual(['undo']);
  });
});
