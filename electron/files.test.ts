/** The main process side of project files, on real files, with the dialogs of Electron answered by the test. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OpenResult, SaveProjectResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { documentsStored, queueExternalProject, registerFiles } from './files.ts';

const electron = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  userData: '',
  /** The answers of the next dialogs, and what was asked. */
  save: [] as (string | null)[],
  open: [] as string[],
  answers: [] as string[],
  asked: [] as string[],
}));

vi.mock('electron', () => ({
  app: { getPath: () => electron.userData },
  BrowserWindow: { fromWebContents: () => ({ id: 1 }) },
  ipcMain: {
    handle: (channel: string, run: (event: unknown, ...args: unknown[]) => Promise<unknown>) =>
      electron.handlers.set(channel, run),
  },
  dialog: {
    showSaveDialog: async (_window: unknown, options: { defaultPath: string }) => {
      electron.asked.push(`save as ${options.defaultPath}`);
      const filePath = electron.save.shift();
      return { canceled: !filePath, filePath: filePath ?? '' };
    },
    showOpenDialog: async () => ({ canceled: electron.open.length === 0, filePaths: electron.open.splice(0, 1) }),
    showMessageBox: async (_window: unknown, options: { message: string; buttons: string[] }) => {
      electron.asked.push(options.message);
      return { response: options.buttons.indexOf(electron.answers.shift() ?? 'Cancel') };
    },
  },
}));

const folder = mkdtempSync(join(tmpdir(), 'pixelmap-test-'));
const at = (name: string) => join(folder, name);

const call = <T>(channel: string, ...args: unknown[]) => electron.handlers.get(channel)?.({ sender: {} }, ...args) as Promise<T>;
const save = (id: string | null, text: string, saveAs = false) =>
  call<SaveProjectResult>(CHANNELS.saveProject, { id, suggestedName: 'Tour.pixelmap', data: Buffer.from(text), saveAs });
const open = async (name: string) => {
  electron.open.push(at(name));
  const result = await call<OpenResult>(CHANNELS.openProject);
  if (result.status !== 'opened') throw new Error(result.status);
  return result;
};
const read = (name: string) => readFileSync(at(name), 'utf8');

beforeAll(() => {
  electron.userData = folder;
  registerFiles(() => true);
});
afterAll(async () => {
  await documentsStored();
  rmSync(folder, { recursive: true, force: true });
});

describe('saving a project', () => {
  let id = '';

  it('asks for a place once, then writes to the same file', async () => {
    electron.save.push(at('Tour.pixelmap'));
    const first = await save(null, 'one');
    expect(first).toMatchObject({ status: 'saved', fileName: 'Tour.pixelmap' });
    id = first.status === 'saved' ? first.id : '';

    electron.asked.length = 0;
    expect(await save(id, 'two')).toEqual({ status: 'saved', id, fileName: 'Tour.pixelmap' });
    expect(read('Tour.pixelmap')).toBe('two');
    expect(electron.asked).toEqual([]);
  });

  it('asks before writing over a change made elsewhere', async () => {
    writeFileSync(at('Tour.pixelmap'), 'other PC');
    electron.answers.push('Cancel');
    expect(await save(id, 'three')).toEqual({ status: 'cancelled' });
    expect(read('Tour.pixelmap')).toBe('other PC');

    electron.answers.push('Overwrite');
    expect(await save(id, 'three')).toMatchObject({ status: 'saved', id });
    expect(read('Tour.pixelmap')).toBe('three');
  });

  it('offers Save as for a change made elsewhere, and binds to the new file', async () => {
    writeFileSync(at('Tour.pixelmap'), 'other PC');
    electron.answers.push('Save as...');
    electron.save.push(at('Mine.pixelmap'));
    const result = await save(id, 'mine');
    expect(result).toMatchObject({ status: 'saved', fileName: 'Mine.pixelmap' });
    expect(result.status === 'saved' && result.id).not.toBe(id);
    expect(read('Tour.pixelmap')).toBe('other PC');
    id = result.status === 'saved' ? result.id : '';
  });

  it('says that the file is gone instead of writing it again', async () => {
    rmSync(at('Mine.pixelmap'));
    electron.asked.length = 0;
    electron.answers.push('Cancel');
    expect(await save(id, 'x')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual(['"Mine.pixelmap" is no longer there.']);
    expect(readdirSync(folder)).not.toContain('Mine.pixelmap');
  });

  it('says that the file cannot be written and offers another place', async () => {
    electron.save.push(at('blocked.pixelmap'));
    const first = await save(null, 'one');
    // A folder in its place cannot be read or written over
    rmSync(at('blocked.pixelmap'));
    mkdirSync(at('blocked.pixelmap'));
    electron.asked.length = 0;
    electron.answers.push('Save as...');
    electron.save.push(at('free.pixelmap'));
    const result = await save(first.status === 'saved' ? first.id : null, 'two');
    expect(electron.asked[0]).toBe('"blocked.pixelmap" could not be written.');
    expect(result).toMatchObject({ status: 'saved', fileName: 'free.pixelmap' });
  });

  it('never writes over an opened .json', async () => {
    writeFileSync(at('old.json'), '{}');
    const opened = await open('old.json');
    electron.asked.length = 0;
    expect(await save(opened.id, 'new')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual([`save as ${at('old.pixelmap')}`]);
    expect(read('old.json')).toBe('{}');
  });

  it('keeps what a binding has seen when the file is opened again and the question is cancelled', async () => {
    writeFileSync(at('two.pixelmap'), 'seen');
    const bound = await open('two.pixelmap');
    writeFileSync(at('two.pixelmap'), 'changed elsewhere');
    await open('two.pixelmap');
    electron.answers.push('Cancel');
    expect(await save(bound.id, 'mine')).toEqual({ status: 'cancelled' });
    expect(read('two.pixelmap')).toBe('changed elsewhere');
  });

  it('refuses requests that are not a project', async () => {
    for (const request of [
      null,
      { id: null, suggestedName: 'a.png', data: Buffer.from('x'), saveAs: false },
      { id: null, suggestedName: 'a.pixelmap', data: 'x', saveAs: false },
      { id: null, suggestedName: 'a.pixelmap', data: Buffer.from('x') },
    ]) {
      expect(await call<SaveProjectResult>(CHANNELS.saveProject, request)).toMatchObject({ status: 'error' });
    }
  });

  it('reads only what it was asked for by an id or the system, never a path of the page', async () => {
    expect(await call(CHANNELS.readProject, at('old.json'))).toEqual({ status: 'none' });
    expect(await call(CHANNELS.openDroppedProject, 'relative.pixelmap')).toEqual({ status: 'none' });
    queueExternalProject(at('two.pixelmap'));
    expect(await call(CHANNELS.takeExternalProject)).toMatchObject({ status: 'opened', fileName: 'two.pixelmap' });
    expect(await call(CHANNELS.takeExternalProject)).toEqual({ status: 'none' });
  });
});
