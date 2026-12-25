import { describe, expect, it } from 'vitest';
import { CANVAS_SHORTCUTS, scrollRows, viewRows } from './shortcutRows';

describe('the wheel and two finger rows', () => {
  const told = (scroll: 'auto' | 'zoom' | 'pan', mac = false) => {
    const rows = scrollRows(CANVAS_SHORTCUTS, scroll, mac);
    expect(rows.map((row) => row.keys)).toEqual(CANVAS_SHORTCUTS.map((row) => row.keys));
    return ['Wheel', 'Two fingers', 'Pinch'].map((keys) => rows.find((row) => row.keys === keys)?.action);
  };

  it('say what the Scroll setting makes of them', () => {
    expect(told('auto')).toEqual(['Zoom at the cursor', 'Pan', 'Zoom at the cursor']);
    expect(told('zoom')).toEqual(['Zoom at the cursor', 'Zoom at the cursor', 'Zoom at the cursor']);
    expect(told('pan')).toEqual(['Pan (Ctrl: zoom)', 'Pan', 'Zoom at the cursor']);
    expect(told('pan', true)[0]).toBe('Pan (Cmd: zoom)');
  });
});

describe('view rows of the shortcuts list', () => {
  it('names each action once on every platform', () => {
    for (const platform of ['web', 'windows', 'mac'] as const) {
      const actions = viewRows(platform).map((row) => row.action);
      expect(actions).toEqual([...new Set(actions)]);
    }
  });

  it('has the keys of the desktop app in the same rows as the plain ones', () => {
    expect(viewRows('web').map((row) => row.keys)).toEqual(['+ / -', 'Shift+1', 'Shift+0']);
    expect(viewRows('windows').map((row) => row.keys)).toEqual([
      '+ / -, Ctrl +/-',
      'Shift+1 / Ctrl+1',
      'Shift+0 / Ctrl+0',
      'F11',
    ]);
  });
});
