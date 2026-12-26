/** The recent files of the main process, on real files, with Electron stubbed. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { OpenResult, RecentFile } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { documentsStored, externalName, queueExternalProject, registerFiles } from './files.ts';
import { checkRecent, recentFiles, watchRecent } from './recentFiles.ts';

/** `stat` is the real one, unless a test makes a drive that does not answer. */
vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof import('node:fs/promises')>();
  return { ...real, stat: vi.fn(real.stat) };
});

const electron = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  listeners: new Map<string, (event: unknown, ...args: unknown[]) => void>(),
  userData: '',
  trusted: true,
  system: [] as string[],
  sent: [] as unknown[],
}));

vi.mock('electron', async () => ({
  utilityProcess: { fork: (await import('./fakeFileProcess.ts')).fakeFileProcess },
  app: {
    getPath: () => electron.userData,
    addRecentDocument: (path: string) => electron.system.push(path),
    clearRecentDocuments: () => electron.system.push('cleared'),
  },
  BrowserWindow: {
    fromWebContents: () => ({
      id: 1,
      isDestroyed: () => false,
      flashFrame: () => {},
      setDocumentEdited: () => {},
      setRepresentedFilename: () => {},
    }),
  },
  ipcMain: {
    handle: (channel: string, run: (event: unknown, ...args: unknown[]) => Promise<unknown>) =>
      electron.handlers.set(channel, run),
    on: (channel: string, listener: (event: unknown, ...args: unknown[]) => void) =>
      electron.listeners.set(channel, listener),
  },
  dialog: {},
}));

/** Linux, where CI runs, has no list of recent documents to hand files to. */
const systemList = process.platform === 'win32' || process.platform === 'darwin';
const folder = mkdtempSync(join(tmpdir(), 'screenmap-recent-'));
const at = (name: string) => join(folder, name);
const event = () => ({ sender: { send: (_channel: string, files: unknown) => electron.sent.push(files) } });
const call = <T>(channel: string, ...args: unknown[]) => electron.handlers.get(channel)?.(event(), ...args) as Promise<T>;
const tell = (channel: string, ...args: unknown[]) => electron.listeners.get(channel)?.(event(), ...args);
const openRecent = (id: unknown) => call<OpenResult>(CHANNELS.openRecent, id);
const names = () => recentFiles().map((file) => file.name);

/** The file is read and becomes the project, as with Open. */
async function open(name: string, text = 'x'): Promise<string> {
  writeFileSync(at(name), text);
  queueExternalProject(at(name));
  const opened = await call<OpenResult>(CHANNELS.takeExternalProject);
  if (opened.status !== 'opened') throw new Error(opened.status);
  tell(CHANNELS.bindDocument, opened.id);
  return opened.id;
}

beforeAll(() => {
  electron.userData = folder;
  // Damaged by whatever: the app starts with an empty list
  writeFileSync(at('recent-files.json'), '[{"id": "broken"');
  registerFiles(() => electron.trusted);
});
afterAll(async () => {
  await documentsStored();
  rmSync(folder, { recursive: true, force: true });
});

describe('the recent files', () => {
  it('start empty where the file of the list is damaged, and write it anew', async () => {
    expect(recentFiles()).toEqual([]);
    await open('Tour.smstudio');
    await documentsStored();
    expect(JSON.parse(readFileSync(at('recent-files.json'), 'utf8'))).toMatchObject([{ path: at('Tour.smstudio') }]);
  });

  it('take a file only once it is the project', async () => {
    writeFileSync(at('Read.smstudio'), 'x');
    queueExternalProject(at('Read.smstudio'));
    // Read, then "Add to current" or a cancelled question: nothing is bound
    await call(CHANNELS.takeExternalProject);
    expect(names()).toEqual(['Tour']);
  });

  it('hand only project files to the lists of the system', async () => {
    electron.system.length = 0;
    await open('Gala.smstudio');
    await open('Plain.json');
    expect(electron.system).toEqual(systemList ? [at('Gala.smstudio')] : []);
    expect(names()).toEqual(['Plain.json', 'Gala', 'Tour']);
  });

  it('check the file of the project on screen', async () => {
    const id = await open('Gala.smstudio');
    tell(CHANNELS.documentState, false, id);
    expect(recentFiles().map((file) => file.current)).toEqual([true, false, false]);
    tell(CHANNELS.documentState, false, null);
    expect(recentFiles().some((file) => file.current)).toBe(false);
  });

  it('open an entry by its id, and nothing else', async () => {
    const [gala] = recentFiles() as [RecentFile];
    for (const id of [undefined, null, 7, '', gala.path, 'D:/Windows/system.ini', { id: gala.id }]) {
      expect(await openRecent(id)).toEqual({ status: 'none' });
    }
    expect(await openRecent(gala.id)).toMatchObject({ status: 'opened', fileName: 'Gala.smstudio' });
  });

  it('say that a file is gone and mark it, until it is back', async () => {
    const tour = recentFiles().find((file) => file.name === 'Tour')!;
    rmSync(at('Tour.smstudio'));
    expect(await openRecent(tour.id)).toEqual({
      status: 'missing',
      recent: tour.id,
      fileName: 'Tour.smstudio',
      folder,
    });
    expect(recentFiles().find((file) => file.id === tour.id)?.missing).toBe(true);
    writeFileSync(at('Tour.smstudio'), 'x');
    checkRecent();
    await vi.waitFor(() => expect(recentFiles().some((file) => file.missing)).toBe(false));
  });

  it('look for the files without being waited for', async () => {
    rmSync(at('Plain.json'));
    checkRecent();
    // Nothing is known yet: it counts as there
    expect(recentFiles().some((file) => file.missing)).toBe(false);
    await vi.waitFor(() => expect(recentFiles().filter((file) => file.missing).map((file) => file.name)).toEqual(['Plain.json']));
    expect(names()).toEqual(['Gala', 'Plain.json', 'Tour']);
  });

  it('call a file on a drive that does not answer missing, asked once however often it is chosen', async () => {
    const gala = recentFiles().find((file) => file.name === 'Gala')!;
    let fail: (err: Error) => void = () => {};
    vi.mocked(stat).mockClear();
    vi.mocked(stat).mockImplementationOnce(() => new Promise((_resolve, reject) => (fail = reject)));
    const chosen = [openRecent(gala.id), openRecent(gala.id), openRecent(gala.id)];
    expect(stat).toHaveBeenCalledTimes(1);
    // What Windows says of a share whose server is off
    fail(Object.assign(new Error('UNKNOWN'), { code: 'UNKNOWN' }));
    const missing = { status: 'missing', recent: gala.id, fileName: 'Gala.smstudio', folder };
    expect(await Promise.all(chosen)).toEqual([missing, missing, missing]);
    expect(recentFiles().find((file) => file.id === gala.id)?.missing).toBe(true);
    checkRecent();
    await vi.waitFor(() => expect(recentFiles().find((file) => file.id === gala.id)?.missing).toBe(false));
  });

  it('keep the message for a file that is there and cannot be read', async () => {
    const gala = recentFiles().find((file) => file.name === 'Gala')!;
    const denied = () => Promise.reject(Object.assign(new Error('EACCES'), { code: 'EACCES' }));
    // The look before reading, and the one the reading makes itself
    vi.mocked(stat).mockImplementationOnce(denied).mockImplementationOnce(denied);
    expect(await openRecent(gala.id)).toMatchObject({ status: 'error' });
    expect(recentFiles().find((file) => file.id === gala.id)?.missing).toBe(false);
  });

  it('answer a choice of the system menu as one of the page', async () => {
    const plain = recentFiles().find((file) => file.name === 'Plain.json')!;
    queueExternalProject({ recent: plain.id });
    expect(externalName()).toBe('Plain.json');
    expect(await call(CHANNELS.takeExternalProject)).toMatchObject({ status: 'missing', recent: plain.id });
    expect(externalName()).toBeUndefined();
  });

  it('do nothing for another page', async () => {
    const before = recentFiles();
    electron.trusted = false;
    electron.sent.length = 0;
    expect(() => openRecent(before[0]!.id)).toThrow('Not allowed');
    tell(CHANNELS.listRecent);
    tell(CHANNELS.removeRecent, before[0]!.id);
    tell(CHANNELS.clearRecent);
    electron.trusted = true;
    expect(electron.sent).toEqual([]);
    expect(recentFiles()).toEqual(before);
  });

  it('forget one entry', () => {
    const [gala] = recentFiles() as [RecentFile];
    tell(CHANNELS.removeRecent, 'no such entry');
    tell(CHANNELS.removeRecent, gala.id);
    expect(names()).toEqual(['Plain.json', 'Tour']);
  });

  // On Windows the call of the system would empty the recent items of every program
  it.each([
    ['win32', []],
    ['darwin', ['cleared']],
    ['linux', []],
  ])('forget all on %s, with those of the system only where they are its own', async (platform, system) => {
    const original = Object.getOwnPropertyDescriptor(process, 'platform')!;
    const menu = vi.fn();
    try {
      await open('Again.smstudio');
      watchRecent(menu);
      electron.system.length = 0;
      Object.defineProperty(process, 'platform', { ...original, value: platform });
      tell(CHANNELS.clearRecent);
    } finally {
      Object.defineProperty(process, 'platform', original);
    }
    expect(electron.system).toEqual(system);
    expect(recentFiles()).toEqual([]);
    // What makes the menus anew
    expect(menu).toHaveBeenCalledOnce();
    await documentsStored();
    expect(readFileSync(at('recent-files.json'), 'utf8')).toBe('[]');
  });
});
