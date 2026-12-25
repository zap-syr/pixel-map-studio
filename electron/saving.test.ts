/** Writing on file systems that reject the flush or the permissions, with those two calls made to fail. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import type * as FsPromises from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { writeSafely } from './saving.ts';

/** The codes the next flush and change of permissions fail with. */
const fail = vi.hoisted(() => ({ sync: '', chmod: '' }));

vi.mock('electron', () => ({ app: {}, BrowserWindow: {}, dialog: {}, ipcMain: {} }));
vi.mock('node:fs/promises', async (importOriginal) => {
  const real = await importOriginal<typeof FsPromises>();
  const rejected = (code: string) => Promise.reject(Object.assign(new Error(code), { code }));
  return {
    ...real,
    open: async (...args: Parameters<typeof real.open>) => {
      const file = await real.open(...args);
      const sync = file.sync.bind(file);
      const chmod = file.chmod.bind(file);
      file.sync = () => (fail.sync ? rejected(fail.sync) : sync());
      file.chmod = (mode) => (fail.chmod ? rejected(fail.chmod) : chmod(mode));
      return file;
    },
  };
});

const folder = mkdtempSync(join(tmpdir(), 'screenmap-write-'));
const path = join(folder, 'a.txt');
afterAll(() => rmSync(folder, { recursive: true, force: true }));

const write = (sync: string, chmod: string) => {
  writeFileSync(path, 'old');
  Object.assign(fail, { sync, chmod });
  return writeSafely(path, Buffer.from('new'));
};

describe('writeSafely', () => {
  it.each(['EINVAL', 'ENOTSUP', 'ENOSYS', 'EPERM'])('writes where flush and permissions answer %s', async (code) => {
    await write(code, code);
    expect(readFileSync(path, 'utf8')).toBe('new');
  });

  it.each([
    ['ENOSPC', ''],
    ['EIO', ''],
    ['', 'EIO'],
  ])('keeps the old file when flush answers "%s" and permissions "%s"', async (sync, chmod) => {
    await expect(write(sync, chmod)).rejects.toThrow();
    expect(readFileSync(path, 'utf8')).toBe('old');
    expect(readdirSync(folder)).toEqual(['a.txt']);
  });
});
