/** Waiting for a page that is slow, with Electron stubbed: a busy one is asked about, never dropped silently. */
import { EventEmitter } from 'node:events';
import type { BrowserWindow } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askPage, BUSY_TIMEOUT_MS, confirmClose, GONE, watchSteps } from './closing.ts';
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
/** What the questions of the system use of a window. */
const shown = { isVisible: () => true, isDestroyed: () => false, flashFrame: () => {} };
const window = { ...shown, webContents: contents } as unknown as BrowserWindow;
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

describe('a page that hangs in a step that waits for the user', () => {
  /** A step that has begun, and what another press of the close button does. */
  const inStep = async () => {
    const send = vi.fn();
    const page = Object.assign(contents, { send });
    const press = watchSteps({ ...shown, webContents: page } as unknown as BrowserWindow);
    const result = ask('started');
    electron.ipc.emit('started', event);
    return { send, press, result };
  };

  it('is left alone while it answers', async () => {
    const { send, press, result } = await inStep();
    void press();
    expect(send).toHaveBeenCalledWith(CHANNELS.ping);
    electron.ipc.emit(CHANNELS.pong, event);
    await wait(BUSY_TIMEOUT_MS * 2);
    expect(electron.questions).toHaveLength(0);
    expect(result.value).toBe('waiting');
    electron.ipc.emit('reply', event, true);
  });

  it('is asked about once, and given up on request', async () => {
    const { press, result } = await inStep();
    void press();
    void press();
    await wait(BUSY_TIMEOUT_MS);
    expect(electron.questions).toHaveLength(1);
    electron.questions[0]?.answer(1);
    await wait(0);
    expect(result.value).toBe(GONE);
  });

  it('takes the question back when it recovers', async () => {
    const { press, result } = await inStep();
    void press();
    await wait(BUSY_TIMEOUT_MS);
    electron.ipc.emit(CHANNELS.pong, event);
    await wait(0);
    expect(electron.questions[0]?.signal?.aborted).toBe(true);
    expect(result.value).toBe('waiting');
    electron.ipc.emit('reply', event, true);
  });

  it('is not probed when no step waits', async () => {
    const send = vi.fn();
    const page = Object.assign(contents, { send });
    await watchSteps({ webContents: page } as unknown as BrowserWindow)();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('closing the window', () => {
  /** A page that begins each step at once and answers it with `replies`; steps without a reply stay open. */
  const closingWindow = (replies: Record<string, unknown>) => {
    const steps: string[] = [];
    const page = Object.assign(contents, {
      send: (channel: string, step: string) => {
        if (channel !== CHANNELS.closeStep) return;
        steps.push(step);
        queueMicrotask(() => {
          electron.ipc.emit(CHANNELS.closeStarted, event);
          if (step in replies) electron.ipc.emit(CHANNELS.closeReply, event, replies[step]);
        });
      },
    });
    const calls: string[] = [];
    const window = {
      webContents: page,
      isDestroyed: () => false,
      isMinimized: () => true,
      isVisible: () => false,
      restore: () => calls.push('restore'),
      show: () => calls.push('show'),
      focus: () => calls.push('focus'),
      hide: () => calls.push('hide'),
    } as unknown as BrowserWindow;
    return { window, steps, calls };
  };
  const unsaved = { unsaved: true };

  it('is closed as blank for a page without a project', async () => {
    const { window, steps } = closingWindow({ check: null });
    expect(await confirmClose(window)).toBe('blank');
    expect(steps).toEqual(['check']);
  });

  it('asks nothing without changes', async () => {
    const { window, steps } = closingWindow({ check: { unsaved: false } });
    expect(await confirmClose(window)).toBe('close');
    expect(steps).toEqual(['check']);
  });

  it.each([
    ['cancel', {}, 'stay', ['check', 'ask']],
    [null, {}, 'stay', ['check', 'ask']],
    ['save', { save: true }, 'close', ['check', 'ask', 'save']],
    ['save', { save: false }, 'stay', ['check', 'ask', 'save']],
    ['discard', { discard: null }, 'close', ['check', 'ask', 'discard']],
  ])('acts on the answer "%s" %j', async (answer, rest, outcome, expected) => {
    const { window, steps, calls } = closingWindow({ check: unsaved, ask: answer, ...rest });
    expect(await confirmClose(window)).toBe(outcome);
    expect(steps).toEqual(expected);
    // Up before the question, and gone at once after "Don't save"
    expect(calls.slice(0, 3)).toEqual(['restore', 'show', 'focus']);
    expect(calls.includes('hide')).toBe(answer === 'discard');
  });

  it.each([
    ['ask', {}, 'stay'],
    ['save', { ask: 'save' }, 'stay'],
  ])('ends the step "%s" of a page that is loaded anew, with nothing done', async (step, rest, outcome) => {
    const { window, steps } = closingWindow({ check: unsaved, ...rest });
    let result = 'waiting';
    void confirmClose(window).then((value) => (result = value));
    await wait(0);
    expect(steps.at(-1)).toBe(step);
    contents.emit('did-navigate');
    await wait(0);
    expect(result).toBe(outcome);
    expect(contents.listenerCount('did-navigate')).toBe(0);
    expect(electron.questions).toHaveLength(0);
  });

  it('waits for the answer as long as it takes, without asking about a busy page', async () => {
    const { window, steps } = closingWindow({ check: unsaved });
    let outcome = 'waiting';
    void confirmClose(window).then((value) => (outcome = value));
    await wait(BUSY_TIMEOUT_MS * 100);
    expect(outcome).toBe('waiting');
    expect(electron.questions).toHaveLength(0);
    expect(steps).toEqual(['check', 'ask']);
    contents.emit('render-process-gone');
    await wait(0);
    expect(outcome).toBe('gone');
  });
});
