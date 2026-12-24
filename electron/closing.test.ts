/** Waiting for a page that is slow, with Electron stubbed: a busy one is asked about, never dropped silently. */
import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askPage, BUSY_TIMEOUT_MS, confirmClose, GONE, watchHung } from './closing.ts';
import { CHANNELS } from './channels.ts';

const electron = vi.hoisted(() => ({
  ipc: null as unknown as { emit: (channel: string, ...args: unknown[]) => void },
  /** The questions that are open. */
  questions: [] as { answer: (response: number) => void; signal?: AbortSignal }[],
}));

vi.mock('electron', async () => {
  const { EventEmitter: Emitter } = await import('node:events');
  const ipcMain = new Emitter();
  electron.ipc = ipcMain;
  return {
    app: {},
    ipcMain,
    dialog: {
      showMessageBox: (_window: unknown, { signal }: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          const answer = (response: number) => resolve({ response });
          // As Electron does: an aborted box counts as cancelled
          signal?.addEventListener('abort', () => answer(0));
          electron.questions.push({ answer, signal });
        }),
    },
  };
});

const contents = Object.assign(new EventEmitter(), { isDestroyed: () => false, isCrashed: () => false });
const window = { webContents: contents, isVisible: () => true } as unknown as BrowserWindow;
const event = { sender: contents };

function ask(started?: string) {
  const result = { value: 'waiting' as unknown };
  void askPage(window, { send: () => {}, reply: 'reply', started }).then((value) => (result.value = value));
  return result;
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  electron.questions.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a busy page', () => {
  it('is waited for while the user says so', async () => {
    const result = ask();
    await wait(BUSY_TIMEOUT_MS);
    electron.questions[0]?.answer(0);
    await wait(BUSY_TIMEOUT_MS);
    expect(electron.questions).toHaveLength(2);
    expect(result.value).toBe('waiting');
    electron.ipc.emit('reply', event, 'done');
    await wait(0);
    expect(electron.questions[1]?.signal?.aborted).toBe(true);
    expect(result.value).toBe('done');
  });

  it('is given up on when the user says so', async () => {
    const result = ask();
    await wait(BUSY_TIMEOUT_MS);
    electron.questions[0]?.answer(1);
    await wait(0);
    expect(result.value).toBe(GONE);
  });

  it('is not asked about once it has begun a step, which may wait for the user', async () => {
    const result = ask('started');
    await wait(BUSY_TIMEOUT_MS);
    electron.ipc.emit('started', event);
    await wait(BUSY_TIMEOUT_MS * 3);
    expect(electron.questions).toHaveLength(1);
    expect(result.value).toBe('waiting');
    electron.ipc.emit('reply', event, true);
    await wait(0);
    expect(result.value).toBe(true);
  });

  it('that crashes is not waited for', async () => {
    const result = ask();
    contents.emit('render-process-gone');
    await wait(0);
    expect(result.value).toBe(GONE);
  });
});

describe('a hung page', () => {
  const hungWindow = () => {
    const destroy = vi.fn();
    const emitter = Object.assign(new EventEmitter(), { isVisible: () => true, isDestroyed: () => false, destroy });
    return { emitter, destroy, press: watchHung(emitter as unknown as BrowserWindow) };
  };

  it('is asked about only while it is hung, and destroyed on request', async () => {
    const { emitter, destroy, press } = hungWindow();
    void press();
    expect(electron.questions).toHaveLength(0);
    emitter.emit('unresponsive');
    void press();
    void press();
    expect(electron.questions).toHaveLength(1);
    electron.questions[0]?.answer(1);
    await wait(0);
    expect(destroy).toHaveBeenCalled();
  });

  it('takes the question back when it recovers', async () => {
    const { emitter, destroy, press } = hungWindow();
    emitter.emit('unresponsive');
    void press();
    emitter.emit('responsive');
    await wait(0);
    expect(electron.questions[0]?.signal?.aborted).toBe(true);
    expect(destroy).not.toHaveBeenCalled();
  });

  it('is not destroyed by an answer given as it recovered', async () => {
    const { emitter, destroy, press } = hungWindow();
    emitter.emit('unresponsive');
    void press();
    electron.questions[0]?.answer(1);
    emitter.emit('responsive');
    await wait(0);
    expect(destroy).not.toHaveBeenCalled();
  });
});

describe('a page without a project', () => {
  it('is closed as blank', async () => {
    const page = Object.assign(contents, {
      send: () => queueMicrotask(() => electron.ipc.emit(CHANNELS.closeReply, event, null)),
    });
    expect(await confirmClose({ webContents: page } as unknown as BrowserWindow)).toBe('blank');
  });
});
