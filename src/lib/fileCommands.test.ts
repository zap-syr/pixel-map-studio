import { describe, expect, it } from 'vitest';
import { createCommandGate, fileMenu, matchFileShortcut, type FilePlatform } from './fileCommands';

const press = (key: string, mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; code: string }> = {}) => ({
  key,
  code: mods.code ?? `Key${key.toUpperCase()}`,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

const listed = (platform: FilePlatform) =>
  fileMenu(platform).map((e) => (e.type === 'command' ? [e.label, e.shortcut].filter(Boolean).join(' ') : '|'));

describe('file commands', () => {
  it('keeps the menu of the browser', () => {
    expect(listed('web')).toEqual([
      'New project',
      'Open... Ctrl+O',
      'Add from file...',
      '|',
      'Save Ctrl+S',
      '|',
      'Export PDF...',
      '|',
      'Settings... Ctrl+,',
    ]);
  });

  it('adds Save as in a browser that writes files, and nothing else', () => {
    const writing = fileMenu('web', true);
    const windows = fileMenu('windows').slice(0, -2).map((e) => e.id);
    // Recent files need paths, which only the desktop app has
    expect(writing.map((e) => e.id)).toEqual(windows.filter((id) => id !== 'openRecent'));
    expect(matchFileShortcut(press('S', { ctrlKey: true, shiftKey: true }), false, writing)).toBe('saveAs');
    expect(matchFileShortcut(press('n', { ctrlKey: true }), false, writing)).toBeNull();
  });

  it('adds Save as, Exit and Ctrl+N on Windows', () => {
    expect(listed('windows')).toEqual([
      'New project Ctrl+N',
      'Open... Ctrl+O',
      'Open recent',
      'Add from file...',
      '|',
      'Save Ctrl+S',
      'Save as... Ctrl+Shift+S',
      '|',
      'Export PDF...',
      '|',
      'Settings... Ctrl+,',
      '|',
      'Exit Alt+F4',
    ]);
  });

  it('opens the settings with Ctrl+, except on macOS, where the menu of the app has them', () => {
    const comma = { ctrlKey: true, code: 'Comma' };
    expect(matchFileShortcut(press(',', comma), false, fileMenu('windows'))).toBe('settings');
    expect(matchFileShortcut(press(',', comma), false, fileMenu('web'))).toBe('settings');
    expect(matchFileShortcut(press(',', { metaKey: true, code: 'Comma' }), true, fileMenu('mac'))).toBeNull();
  });

  it('has Close Window and no Exit on macOS, in title case', () => {
    expect(listed('mac')).toEqual([
      'New Project Ctrl+N',
      'Open... Ctrl+O',
      'Open Recent',
      'Add from File...',
      '|',
      'Close Window Ctrl+W',
      'Save Ctrl+S',
      'Save As... Ctrl+Shift+S',
      '|',
      'Export PDF...',
    ]);
  });

  it('leaves the key of Close Window to the system menu', () => {
    expect(matchFileShortcut(press('w', { metaKey: true }), true, fileMenu('mac'))).toBeNull();
  });

  it('matches the shortcuts, with Cmd on macOS and on other layouts', () => {
    const windows = fileMenu('windows');
    expect(matchFileShortcut(press('o', { ctrlKey: true }), false, windows)).toBe('open');
    expect(matchFileShortcut(press('s', { metaKey: true }), true, fileMenu('mac'))).toBe('save');
    expect(matchFileShortcut(press('\u044b', { ctrlKey: true, code: 'KeyS' }), false, windows)).toBe('save');
    expect(matchFileShortcut(press('n', { ctrlKey: true }), false, windows)).toBe('new');
    expect(matchFileShortcut(press('S', { ctrlKey: true, shiftKey: true }), false, windows)).toBe('saveAs');
    expect(matchFileShortcut(press('\u042b', { ctrlKey: true, shiftKey: true, code: 'KeyS' }), false, windows)).toBe(
      'saveAs',
    );
  });

  it('leaves every other key alone', () => {
    const web = fileMenu('web');
    expect(matchFileShortcut(press('n', { ctrlKey: true }), false, web)).toBeNull();
    expect(matchFileShortcut(press('s', { ctrlKey: true, shiftKey: true }), false, web)).toBeNull();
    expect(matchFileShortcut(press('s'), false, web)).toBeNull();
    // Alt+F4 belongs to the system
    expect(matchFileShortcut(press('F4', { code: 'F4' }), false, fileMenu('windows'))).toBeNull();
  });
});

describe('command gate', () => {
  it('runs one press once, whether the page or the system menu hears it first', () => {
    for (const [first, second] of [['key', 'menu'], ['menu', 'key']] as const) {
      const passes = createCommandGate();
      expect(passes('save', first, 1000)).toBe(true);
      expect(passes('save', second, 1020)).toBe(false);
    }
  });

  it('lets repeated and unrelated commands through', () => {
    const passes = createCommandGate();
    expect(passes('save', 'key', 1000)).toBe(true);
    expect(passes('save', 'key', 1100)).toBe(true);
    expect(passes('open', 'menu', 1110)).toBe(true);
    expect(passes('open', 'key', 2000)).toBe(true);
  });
});
