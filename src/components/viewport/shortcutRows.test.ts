import { describe, expect, it } from 'vitest';
import { viewRows } from './shortcutRows';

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
