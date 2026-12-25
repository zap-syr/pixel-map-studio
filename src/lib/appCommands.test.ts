import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { appMenus, editMenu, matchHistoryShortcut, matchViewShortcut } from './appCommands';
import { APP_INFO } from './appInfo';
import type { FilePlatform } from './fileCommands';

const listed = (platform: FilePlatform, index: number) =>
  appMenus(platform)[index]?.entries.map((e) =>
    e.type === 'command' ? [e.label, e.shortcut].filter(Boolean).join(' ') : '|',
  );

const press = (key: string, code: string, mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({
  key,
  code,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  ...mods,
});

describe('menus', () => {
  it('are File, Edit, View and Help', () => {
    expect(appMenus('windows').map((menu) => menu.label)).toEqual(['File', 'Edit', 'View', 'Help']);
  });

  it('show Edit the same in a browser and on Windows', () => {
    expect(listed('windows', 1)).toEqual([
      'Undo Ctrl+Z',
      'Redo Ctrl+Y',
      '|',
      'Cut Ctrl+X',
      'Copy Ctrl+C',
      'Paste Ctrl+V',
      'Duplicate Ctrl+D',
      'Delete Del',
      '|',
      'Select all Ctrl+A',
    ]);
    expect(listed('web', 1)).toEqual(listed('windows', 1));
  });

  it('write Edit as macOS does', () => {
    expect(listed('mac', 1)).toEqual([
      'Undo Ctrl+Z',
      'Redo Shift+Ctrl+Z',
      '|',
      'Cut Ctrl+X',
      'Copy Ctrl+C',
      'Paste Ctrl+V',
      'Duplicate Ctrl+D',
      'Delete',
      '|',
      'Select All Ctrl+A',
    ]);
  });

  it('name "Delete" after what it does on a canvas', () => {
    const label = (platform: FilePlatform) =>
      editMenu(platform, { canvas: true }).flatMap((e) => (e.type === 'command' && e.id === 'delete' ? [e.label] : []));
    expect([label('windows'), label('mac')]).toEqual([['Remove from canvas'], ['Remove from Canvas']]);
    const wiring = [{ chain: true }, { circuit: true }].flatMap((what) =>
      editMenu('windows', what).flatMap((e) => (e.type === 'command' && e.id === 'delete' ? [e.label] : [])),
    );
    expect(wiring).toEqual(['Delete chain', 'Delete circuit']);
    const slice = editMenu('windows', { output: true }).find((e) => e.type === 'command' && e.id === 'delete');
    expect(slice).toMatchObject({ label: 'Remove from output', shortcut: 'Del' });
  });

  it('show the keys of the view in the desktop app on Windows', () => {
    expect(listed('windows', 2)).toEqual([
      'Zoom in Ctrl++',
      'Zoom out Ctrl+-',
      'Fit Ctrl+1',
      '100% Ctrl+0',
      '|',
      'Comfortable density',
      'Compact density',
      '|',
      'Full screen F11',
    ]);
    expect(listed('windows', 3)).toEqual([
      'Keyboard shortcuts',
      '|',
      'Release notes',
      'Report a problem',
      '|',
      'About ScreenMap Studio',
    ]);
  });

  it('show the plain keys and no full screen in a browser', () => {
    expect(listed('web', 2)).toEqual([
      'Zoom in +',
      'Zoom out -',
      'Fit Shift+1',
      '100% Shift+0',
      '|',
      'Comfortable density',
      'Compact density',
    ]);
    expect(listed('web', 3)).toEqual(listed('windows', 3));
  });

  it('have no About in Help on macOS', () => {
    expect(listed('mac', 3)).toEqual(['Keyboard Shortcuts', '|', 'Release Notes', 'Report a Problem']);
  });

  it('take name, version and copyright from package.json', () => {
    expect(APP_INFO).toEqual({
      name: pkg.productName,
      version: pkg.version,
      copyright: pkg.copyright,
      license: pkg.license,
    });
  });
});

describe('history keys', () => {
  const run = (mac: boolean, events: ReturnType<typeof press>[]) => events.map((e) => matchHistoryShortcut(e, mac));

  it('are Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z, also on a Cyrillic layout', () => {
    const events = [
      press('z', 'KeyZ', { ctrlKey: true }),
      press('y', 'KeyY', { ctrlKey: true }),
      press('Z', 'KeyZ', { ctrlKey: true, shiftKey: true }),
      press('\u044f', 'KeyZ', { ctrlKey: true }),
      press('\u043d', 'KeyY', { ctrlKey: true }),
    ];
    expect(run(false, events)).toEqual(['undo', 'redo', 'redo', 'undo', 'redo']);
  });

  it('are Cmd+Z and Shift+Cmd+Z on macOS, with no Cmd+Y', () => {
    const events = [
      press('z', 'KeyZ', { metaKey: true }),
      press('z', 'KeyZ', { metaKey: true, shiftKey: true }),
      press('y', 'KeyY', { metaKey: true }),
      press('z', 'KeyZ', { ctrlKey: true }),
    ];
    expect(run(true, events)).toEqual(['undo', 'redo', null, null]);
  });
});

describe('view keys', () => {
  const ids = (platform: FilePlatform, events: ReturnType<typeof press>[]) =>
    events.map((e) => matchViewShortcut(e, platform)?.id ?? null);

  it('takes the plain keys everywhere', () => {
    for (const platform of ['web', 'windows', 'mac'] as const) {
      const events = [press('+', 'Equal', { shiftKey: true }), press('-', 'Minus'), press('!', 'Digit1', { shiftKey: true })];
      expect(ids(platform, events)).toEqual(['zoomIn', 'zoomOut', 'fit']);
    }
  });

  it('takes Ctrl on Windows and Cmd on macOS, also from the numeric pad', () => {
    for (const [platform, mod] of [['windows', { ctrlKey: true }], ['mac', { metaKey: true }]] as const) {
      const events = [
        press('=', 'Equal', mod),
        press('+', 'Equal', { ...mod, shiftKey: true }),
        press('+', 'NumpadAdd', mod),
        press('-', 'Minus', mod),
        press('-', 'NumpadSubtract', mod),
        press('1', 'Digit1', mod),
        press('1', 'Numpad1', mod),
        press('0', 'Digit0', mod),
        press('0', 'Numpad0', mod),
      ];
      expect(ids(platform, events)).toEqual([
        'zoomIn',
        'zoomIn',
        'zoomIn',
        'zoomOut',
        'zoomOut',
        'fit',
        'fit',
        'actualSize',
        'actualSize',
      ]);
    }
  });

  it('follows other layouts', () => {
    const mod = { ctrlKey: true };
    const events = [
      // AZERTY types "&" and "a with grave" on the digit keys, and "-" on the key of 6
      press('&', 'Digit1', mod),
      press('\u00e0', 'Digit0', mod),
      press('-', 'Digit6', mod),
      // QWERTZ has "+" right of U; a Swiss one has it on Shift+1
      press('+', 'BracketRight', mod),
      press('+', 'Digit1', { ...mod, shiftKey: true }),
    ];
    expect(ids('windows', events)).toEqual(['fit', 'actualSize', 'zoomOut', 'zoomIn', 'zoomIn']);
  });

  it('leaves the numeric pad without Num Lock, AltGr and the other system alone', () => {
    const events = [
      press('End', 'Numpad1', { ctrlKey: true }),
      press('Insert', 'Numpad0', { ctrlKey: true }),
      press('-', 'Minus', { ctrlKey: true, altKey: true }),
      press('1', 'Digit1', { metaKey: true }),
    ];
    expect(ids('windows', events)).toEqual([null, null, null, null]);
    expect(ids('mac', [press('1', 'Digit1', { ctrlKey: true })])).toEqual([null]);
  });

  it('leaves every Ctrl key to the browser', () => {
    const events = [press('=', 'Equal', { ctrlKey: true }), press('1', 'Digit1', { ctrlKey: true }), press('F11', 'F11')];
    expect(ids('web', events)).toEqual([null, null, null]);
  });

  it('has F11 for full screen on Windows only, marked as a key that works in a field', () => {
    expect(matchViewShortcut(press('F11', 'F11'), 'windows')).toEqual({ id: 'fullScreen', modified: true });
    expect(matchViewShortcut(press('F11', 'F11'), 'mac')).toBeNull();
    expect(matchViewShortcut(press('+', 'Equal'), 'windows')).toEqual({ id: 'zoomIn', modified: false });
  });
});
