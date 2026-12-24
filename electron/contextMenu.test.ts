import { describe, expect, it } from 'vitest';
import { contextMenuTemplate } from './contextMenu.ts';

const flags = {
  canUndo: true,
  canRedo: true,
  canCut: false,
  canCopy: true,
  canPaste: true,
  canDelete: false,
  canSelectAll: true,
  canEditRichly: false,
};
const field = { isEditable: true, selectionText: '', editFlags: flags };
const labels = (items: ReturnType<typeof contextMenuTemplate>) => items.map((item) => item.label ?? '-');

describe('context menu', () => {
  it('offers the clipboard in a field, in the style of the system', () => {
    expect(labels(contextMenuTemplate(field, 'win32'))).toEqual(['Cut', 'Copy', 'Paste', '-', 'Select all']);
    expect(labels(contextMenuTemplate(field, 'darwin'))).toEqual(['Cut', 'Copy', 'Paste', '-', 'Select All']);
  });

  it('enables what can be done and shows no shortcuts', () => {
    const items = contextMenuTemplate(field, 'win32').filter((item) => item.type !== 'separator');
    expect(items.map((item) => item.enabled)).toEqual([false, true, true, true]);
    expect(items.map((item) => item.accelerator)).toEqual(['', '', '', '']);
  });

  it('offers only Copy for selected text elsewhere, and nothing without any', () => {
    const text = { ...field, isEditable: false, selectionText: 'Project saved' };
    expect(labels(contextMenuTemplate(text, 'darwin'))).toEqual(['Copy']);
    for (const selectionText of ['', '  \n ']) {
      expect(contextMenuTemplate({ ...text, selectionText }, 'win32')).toEqual([]);
    }
  });
});
