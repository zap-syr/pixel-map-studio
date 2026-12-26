/** The question of a batch export about files its folder already has, on real files. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BatchStartResult, SaveResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { registerSaving } from './saving.ts';

const electron = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  folder: '',
}));

vi.mock('electron', async () => ({
  utilityProcess: { fork: (await import('./fakeFileProcess.ts')).fakeFileProcess },
  app: { getPath: () => electron.folder },
  BrowserWindow: { fromWebContents: () => ({ id: 1, isDestroyed: () => false, flashFrame: () => {} }) },
  ipcMain: {
    handle: (channel: string, run: (event: unknown, ...args: unknown[]) => Promise<unknown>) =>
      electron.handlers.set(channel, run),
  },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [electron.folder] }) },
}));

const call = <T>(channel: string, ...args: unknown[]) => electron.handlers.get(channel)?.({ sender: {} }, ...args) as Promise<T>;
const names = ['a.png', 'b.png'];
const begin = () => call<BatchStartResult>(CHANNELS.beginBatch, names);
const answer = (asked: BatchStartResult, replace: boolean) =>
  call<BatchStartResult>(CHANNELS.answerBatch, asked.status === 'ask' ? asked.token : '', replace);
const at = (name: string) => join(electron.folder, name);
const write = (batch: BatchStartResult, name: string) =>
  call<SaveResult>(CHANNELS.writeBatchFile, batch.status === 'ready' ? batch.batchId : '', name, Buffer.from('new'));

beforeAll(() => registerSaving(() => true));
beforeEach(() => {
  electron.folder = mkdtempSync(join(tmpdir(), 'screenmap-batch-'));
});
afterAll(() => rmSync(electron.folder, { recursive: true, force: true }));

describe('a batch export', () => {
  it('asks nothing for an empty folder', async () => {
    expect(await begin()).toMatchObject({ status: 'ready' });
  });

  it('takes every output a project can hold, and names the limit beyond it', async () => {
    const many = (count: number) =>
      call<BatchStartResult>(CHANNELS.beginBatch, Array.from({ length: count }, (_, i) => `${i}.png`));
    expect(await many(8192)).toMatchObject({ status: 'ready' });
    expect(await many(8193)).toEqual({
      status: 'error',
      message: 'One export writes up to 8192 files. Export fewer at a time.',
    });
    expect(await many(0)).toEqual({ status: 'error', message: 'There is nothing to save' });
  });

  it('writes only after the answer to replace', async () => {
    writeFileSync(at('a.png'), 'old');
    const asked = await begin();
    expect(asked).toMatchObject({ status: 'ask', files: ['a.png'], count: 1 });
    expect(await write(asked, 'a.png')).toMatchObject({ status: 'error' });

    const batch = await answer(asked, true);
    expect(await write(batch, 'a.png')).toMatchObject({ status: 'saved' });
    expect(readFileSync(at('a.png'), 'utf8')).toBe('new');
  });

  it('is cancelled by no, and by an answer to a question that is not open', async () => {
    writeFileSync(at('a.png'), 'old');
    const first = await begin();
    const second = await begin();
    expect(await answer(first, true)).toEqual({ status: 'cancelled' });
    expect(await answer(second, false)).toEqual({ status: 'cancelled' });
    expect(await answer(second, true)).toEqual({ status: 'cancelled' });
    expect(readFileSync(at('a.png'), 'utf8')).toBe('old');
  });

  it('asks again about files that came meanwhile', async () => {
    writeFileSync(at('a.png'), 'old');
    const asked = await begin();
    writeFileSync(at('b.png'), 'came later');
    const again = await answer(asked, true);
    expect(again).toMatchObject({ status: 'ask', files: ['a.png', 'b.png'], count: 2 });
    expect(await answer(again, true)).toMatchObject({ status: 'ready' });
  });
});
