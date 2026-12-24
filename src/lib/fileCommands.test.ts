import { describe, expect, it } from 'vitest';
import { FILE_MENU, matchFileShortcut } from './fileCommands';

const press = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; code: string }> = {}) => ({
  key,
  code: mods.code ?? `Key${key.toUpperCase()}`,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('file commands', () => {
  it('lists the commands of the menu in its order', () => {
    expect(FILE_MENU.map((e) => (e.type === 'command' ? e.label : '|'))).toEqual([
      'New project',
      'Open...',
      'Add from file...',
      '|',
      'Save',
      '|',
      'Export PDF...',
    ]);
  });

  it('matches the shortcuts, with Cmd on macOS and on other layouts', () => {
    expect(matchFileShortcut(press('o', { ctrlKey: true }), false)).toBe('open');
    expect(matchFileShortcut(press('s', { metaKey: true }), true)).toBe('save');
    expect(matchFileShortcut(press('\u044b', { ctrlKey: true, code: 'KeyS' }), false)).toBe('save');
  });

  it('leaves every other key alone', () => {
    expect(matchFileShortcut(press('n', { ctrlKey: true }), false)).toBeNull();
    expect(matchFileShortcut(press('s', { ctrlKey: true, shiftKey: true }), false)).toBeNull();
    expect(matchFileShortcut(press('s'), false)).toBeNull();
  });
});
