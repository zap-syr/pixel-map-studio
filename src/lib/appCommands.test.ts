import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { appMenus, matchViewShortcut } from './appCommands';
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
  it('are File, View and Help', () => {
    expect(appMenus('windows').map((menu) => menu.label)).toEqual(['File', 'View', 'Help']);
  });

  it('show the keys of the desktop app on Windows', () => {
    expect(listed('windows', 1)).toEqual([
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
    expect(listed('windows', 2)).toEqual([
      'Keyboard shortcuts',
      '|',
      'Release notes',
      'Report a problem',
      '|',
      'About ScreenMap Studio',
    ]);
  });

  it('show the plain keys and no full screen in a browser', () => {
    expect(listed('web', 1)).toEqual([
      'Zoom in +',
      'Zoom out -',
      'Fit Shift+1',
      '100% Shift+0',
      '|',
      'Comfortable density',
      'Compact density',
    ]);
    expect(listed('web', 2)).toEqual(listed('windows', 2));
  });

  it('have no About in Help on macOS', () => {
    expect(listed('mac', 2)).toEqual(['Keyboard Shortcuts', '|', 'Release Notes', 'Report a Problem']);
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
