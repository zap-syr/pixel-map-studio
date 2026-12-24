/** Bringing the window forward while a dialog of the system is open, with Electron stubbed. */
import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bringForward, messageBox, openDialog } from './dialogs.ts';

const electron = vi.hoisted(() => ({ close: () => {} }));

vi.mock('electron', () => ({
  dialog: {
    showMessageBox: () => new Promise<void>((resolve) => (electron.close = resolve)),
    showOpenDialog: () => new Promise<void>((resolve) => (electron.close = resolve)),
  },
}));

const calls: string[] = [];
let minimized = false;
const note = (name: string) => () => void calls.push(name);
const window = {
  isDestroyed: () => false,
  isMinimized: () => minimized,
  restore: note('restore'),
  show: note('show'),
  focus: note('focus'),
  moveTop: note('moveTop'),
  flashFrame: (on: boolean) => void calls.push(`flash ${on}`),
} as unknown as BrowserWindow;

beforeEach(() => {
  calls.length = 0;
  minimized = false;
});

describe.runIf(process.platform !== 'darwin')('a second start while a dialog is open', () => {
  it.each([
    ['a question', () => messageBox(window, { message: 'Busy' })],
    ['a file dialog', () => openDialog(window, {})],
  ])('leaves the focus with %s', async (_kind, show) => {
    const shown = show();
    bringForward(window);
    expect(calls).toEqual(['moveTop', 'flash true']);
    electron.close();
    await shown;
    calls.length = 0;
    bringForward(window);
    expect(calls).toEqual(['show', 'focus']);
  });

  it.each([
    ['a question', () => messageBox(window, { message: 'Busy' })],
    ['a file dialog', () => openDialog(window, {})],
  ])('only flashes a minimized window with %s', async (_kind, show) => {
    minimized = true;
    const shown = show();
    bringForward(window);
    expect(calls).toEqual(['flash true']);
    electron.close();
    await shown;
    calls.length = 0;
    bringForward(window);
    expect(calls).toEqual(['restore', 'show', 'focus']);
  });
});
