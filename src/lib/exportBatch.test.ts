/** What a batch export reports: it must not count as done when nothing was saved. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadBatch } from './exportPng';

afterEach(() => {
  vi.unstubAllGlobals();
});

const job = (name: string) => ({ fileName: `${name}.png`, label: name, render: async () => new Blob(['x']) });
const desktop = (over: object) => vi.stubGlobal('window', { pixelmapDesktop: over });

describe('downloadBatch in the desktop app', () => {
  it('is cancelled with the folder dialog', async () => {
    desktop({ beginBatch: async () => ({ status: 'cancelled' }) });
    expect(await downloadBatch([job('a'), job('b')])).toBe(false);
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
