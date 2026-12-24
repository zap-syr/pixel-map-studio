/** Bringing the window forward while a dialog of the system is open, with Electron stubbed. */
import type { BrowserWindow } from 'electron';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bringForward, messageBox, openDialog } from './dialogs.ts';

const electron = vi.hoisted(() => ({
  questions: [] as { answer: (response: number) => void }[],
  closeFile: () => {},
}));

vi.mock('electron', () => ({
  dialog: {
    showMessageBox: (_window: unknown, { signal }: { signal: AbortSignal }) =>
      new Promise((resolve) => {
        // As Electron does: an aborted box answers with its cancel button
        signal.addEventListener('abort', () => resolve({ response: 9 }));
        electron.questions.push({ answer: (response) => resolve({ response }) });
      }),
    showOpenDialog: () => new Promise<void>((resolve) => (electron.closeFile = resolve)),
  },
}));

const calls: string[] = [];
const note = (name: string) => () => void calls.push(name);
const window = {
  isDestroyed: () => false,
  isMinimized: () => false,
  restore: note('restore'),
  show: note('show'),
  focus: note('focus'),
  moveTop: note('moveTop'),
  flashFrame: (on: boolean) => void calls.push(`flash ${on}`),
} as unknown as BrowserWindow;

const settle = () => new Promise((resolve) => setTimeout(resolve));

beforeEach(() => {
  calls.length = 0;
  electron.questions.length = 0;
});

describe.runIf(process.platform !== 'darwin')('a second start while a dialog is open', () => {
  it('puts the question again, after the window has the focus, and takes only its answer', async () => {
    const asked = messageBox(window, { message: 'Save?' });
    bringForward(window);
    expect(calls).toEqual(['show', 'focus']);
    await settle();
    expect(electron.questions).toHaveLength(2);
    electron.questions[1]?.answer(1);
    expect((await asked).response).toBe(1);
  });

  it('lets the one who asked close the question', async () => {
    const own = new AbortController();
    const asked = messageBox(window, { message: 'Busy', signal: own.signal });
    own.abort();
    expect((await asked).response).toBe(9);
    expect(electron.questions).toHaveLength(1);
  });

  it('leaves the focus with a file dialog', async () => {
    const shown = openDialog(window, {});
    bringForward(window);
    expect(calls).toEqual(['moveTop', 'flash true']);
    electron.closeFile();
    await shown;
    calls.length = 0;
    bringForward(window);
    expect(calls).toEqual(['show', 'focus']);
  });
});
