/** The answers of the preload to the steps of closing, with Electron stubbed. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClosingHandlers, DesktopBridge } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';

const electron = vi.hoisted(() => ({
  bridge: null as unknown as DesktopBridge,
  listeners: new Map<string, (event: unknown, ...args: unknown[]) => void>(),
  replies: [] as unknown[],
}));

vi.mock('electron', () => ({
  contextBridge: { exposeInMainWorld: (_name: string, bridge: DesktopBridge) => (electron.bridge = bridge) },
  ipcRenderer: {
    on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
      electron.listeners.set(channel, listener),
    send: (channel: string, result: unknown) => {
      if (channel === 'screenmap:close-reply') electron.replies.push(result);
    },
    invoke: () => Promise.resolve(),
  },
  webUtils: {},
}));

beforeAll(async () => {
  await import('./preload.ts');
});
beforeEach(() => {
  vi.useFakeTimers();
  electron.replies.length = 0;
});
afterEach(() => {
  vi.useRealTimers();
});

/** Handlers whose question is answered by the test. */
function page() {
  let answer: (value: 'save') => void = () => {};
  const handlers: ClosingHandlers = {
    check: async () => ({ unsaved: true }),
    ask: () => new Promise((resolve) => (answer = resolve)),
    save: async () => true,
    discard: async () => {},
  };
  return { handlers, answer: () => answer('save') };
}
const ask = () => electron.listeners.get(CHANNELS.closeStep)?.({}, 'ask');
const wait = () => vi.advanceTimersByTimeAsync(1);

describe('a step of closing', () => {
  it('is answered with nothing once the page has lost its handlers, and not again', async () => {
    const lost = page();
    electron.bridge.onClosing(lost.handlers);
    ask();
    electron.bridge.onClosing(null);
    await wait();
    expect(electron.replies).toEqual([null]);
    lost.answer();
    await wait();
    expect(electron.replies).toEqual([null]);
  });

  it('stays open when the handlers are only registered anew', async () => {
    const first = page();
    electron.bridge.onClosing(first.handlers);
    ask();
    electron.bridge.onClosing(null);
    electron.bridge.onClosing(page().handlers);
    await wait();
    expect(electron.replies).toEqual([]);
    first.answer();
    await wait();
    expect(electron.replies).toEqual(['save']);
  });
});
