/** What a batch export reports: it must not count as done when nothing was saved. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBatch } from './exportPng';
import { onReplaceQuestion } from './replaceQuestion';

afterEach(() => {
  vi.unstubAllGlobals();
});

const job = (name: string) => ({ fileName: `${name}.png`, label: name, render: async () => new Blob(['x']) });
const desktop = (over: object) => vi.stubGlobal('window', { screenmapDesktop: over });

describe('downloadBatch in the desktop app', () => {
  it('is cancelled with the folder dialog', async () => {
    desktop({ beginBatch: async () => ({ status: 'cancelled' }) });
    expect(await downloadBatch([job('a'), job('b')])).toBe(false);
  });

  it('passes the answers about existing files on, until the folder is agreed on', async () => {
    const asked: number[] = [];
    const answers: [string, boolean][] = [];
    desktop({
      beginBatch: async () => ({ status: 'ask', token: '1', files: ['a.png'], count: 1 }),
      answerBatch: async (token: string, replace: boolean) => {
        answers.push([token, replace]);
        return replace ? { status: 'ask', token: '2', files: [], count: 2 } : { status: 'cancelled' };
      },
    });
    onReplaceQuestion(async ({ count }) => {
      asked.push(count);
      return asked.length < 2;
    });
    expect(await downloadBatch([job('a'), job('b')])).toBe(false);
    expect(asked).toEqual([1, 2]);
    expect(answers).toEqual([['1', true], ['2', false]]);
    onReplaceQuestion(null);
  });

  it('is cancelled with the save dialog of a single file', async () => {
    desktop({ saveFile: async () => ({ status: 'cancelled' }) });
    expect(await downloadBatch([job('a')])).toBe(false);
  });

  it('fails when a file could not be written', async () => {
    desktop({
      beginBatch: async () => ({ status: 'ready', batchId: '1' }),
      writeBatchFile: async () => ({ status: 'error', message: 'no' }),
    });
    await expect(downloadBatch([job('a'), job('b')])).rejects.toThrow('Failed to save 2 file(s)');
  });
});
