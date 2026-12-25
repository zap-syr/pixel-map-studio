/** The main process side of project files, on real files, with the dialogs of Electron answered by the test. */
import {
  chmodSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fileQuestionText } from '../src/lib/questionTexts.ts';
import type { DesktopSaveResult, FileAnswer, OpenResult, SaveProjectResult } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { documentsStored, queueExternalProject, registerFiles } from './files.ts';

const electron = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => Promise<unknown>>(),
  userData: '',
  /** The answers of the next dialogs, and what was asked. */
  save: [] as (string | null)[],
  open: [] as string[],
  answers: [] as ('overwrite' | 'saveAs' | 'cancel')[],
  asked: [] as string[],
}));

vi.mock('electron', () => ({
  app: { getPath: () => electron.userData },
  BrowserWindow: { fromWebContents: () => ({ id: 1, isDestroyed: () => false, flashFrame: () => {} }) },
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
  },
}));

const folder = mkdtempSync(join(tmpdir(), 'screenmap-test-'));
const at = (name: string) => join(folder, name);

const call = <T>(channel: string, ...args: unknown[]) => electron.handlers.get(channel)?.({ sender: {} }, ...args) as Promise<T>;
/** The revision the page holds for each id. */
const revisions = new Map<string, string>();
const request = (id: string | null, text: string, saveAs = false) => {
  const revision = (id && revisions.get(id)) || null;
  return { id, revision, suggestedName: 'Tour.smstudio', data: Buffer.from(text), saveAs };
};
const ask = (id: string, text: string) => call<DesktopSaveResult>(CHANNELS.saveProject, request(id, text));
const answer = (asked: DesktopSaveResult, how: FileAnswer) =>
  call<DesktopSaveResult>(CHANNELS.answerSave, asked.status === 'ask' ? asked.token : '', how);
/** Saves as the page does, answering each question with the next of `electron.answers`. */
const save = async (id: string | null, text: string, saveAs = false) => {
  let result = await call<DesktopSaveResult>(CHANNELS.saveProject, request(id, text, saveAs));
  while (result.status === 'ask') {
    electron.asked.push(fileQuestionText(result.question));
    result = await answer(result, electron.answers.shift() ?? 'cancel');
  }
  if (result.status === 'saved') revisions.set(result.id, result.revision);
  return result as SaveProjectResult;
};
const open = async (name: string) => {
  electron.open.push(at(name));
  const result = await call<OpenResult>(CHANNELS.openProject);
  if (result.status !== 'opened') throw new Error(result.status);
  revisions.set(result.id, result.revision);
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
    electron.save.push(at('Tour.smstudio'));
    const first = await save(null, 'one');
    expect(first).toMatchObject({ status: 'saved', fileName: 'Tour.smstudio' });
    id = first.status === 'saved' ? first.id : '';

    electron.asked.length = 0;
    const saved = { status: 'saved', id, fileName: 'Tour.smstudio', revision: expect.any(String) };
    expect(await save(id, 'two')).toEqual(saved);
    expect(read('Tour.smstudio')).toBe('two');
    expect(electron.asked).toEqual([]);
  });

  it('asks before writing over a change made elsewhere', async () => {
    writeFileSync(at('Tour.smstudio'), 'other PC');
    electron.answers.push('cancel');
    expect(await save(id, 'three')).toEqual({ status: 'cancelled' });
    expect(read('Tour.smstudio')).toBe('other PC');

    electron.answers.push('overwrite');
    expect(await save(id, 'three')).toMatchObject({ status: 'saved', id });
    expect(read('Tour.smstudio')).toBe('three');
  });

  it('takes an answer once, and only for the question that is open', async () => {
    writeFileSync(at('Tour.smstudio'), 'other PC');
    const first = await ask(id, 'late');
    const second = await ask(id, 'now');
    expect(await answer(first, 'overwrite')).toEqual({ status: 'cancelled' });
    expect(read('Tour.smstudio')).toBe('other PC');
    expect(await answer(second, 'overwrite')).toMatchObject({ status: 'saved' });
    writeFileSync(at('Tour.smstudio'), 'other PC');
    expect(await answer(second, 'overwrite')).toEqual({ status: 'cancelled' });
    expect(read('Tour.smstudio')).toBe('other PC');
  });

  it('asks again when the file changes once more before Overwrite', async () => {
    writeFileSync(at('Tour.smstudio'), 'other PC');
    const asked = await ask(id, 'mine');
    writeFileSync(at('Tour.smstudio'), 'changed again');
    const again = await answer(asked, 'overwrite');
    expect(again).toMatchObject({ status: 'ask', question: { kind: 'changed' } });
    expect(read('Tour.smstudio')).toBe('changed again');
    expect(await answer(again, 'overwrite')).toMatchObject({ status: 'saved' });
    expect(read('Tour.smstudio')).toBe('mine');
  });

  it('offers Save as for a change made elsewhere, and binds to the new file', async () => {
    writeFileSync(at('Tour.smstudio'), 'other PC');
    electron.answers.push('saveAs');
    electron.save.push(at('Mine.smstudio'));
    const result = await save(id, 'mine');
    expect(result).toMatchObject({ status: 'saved', fileName: 'Mine.smstudio' });
    expect(result.status === 'saved' && result.id).not.toBe(id);
    expect(read('Tour.smstudio')).toBe('other PC');
    id = result.status === 'saved' ? result.id : '';
  });

  it('says that the file is gone instead of writing it again', async () => {
    rmSync(at('Mine.smstudio'));
    electron.asked.length = 0;
    electron.answers.push('cancel');
    expect(await save(id, 'x')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual([fileQuestionText({ kind: 'missing', name: 'Mine.smstudio' })]);
    expect(readdirSync(folder)).not.toContain('Mine.smstudio');
    // Overwrite is for a changed file only
    expect(await answer(await ask(id, 'x'), 'overwrite')).toEqual({ status: 'cancelled' });
    expect(readdirSync(folder)).not.toContain('Mine.smstudio');
  });

  it('says that the file cannot be written and offers another place', async () => {
    electron.save.push(at('blocked.smstudio'));
    const first = await save(null, 'one');
    // A folder in its place cannot be read or written over
    rmSync(at('blocked.smstudio'));
    mkdirSync(at('blocked.smstudio'));
    electron.asked.length = 0;
    electron.answers.push('saveAs');
    electron.save.push(at('free.smstudio'));
    const result = await save(first.status === 'saved' ? first.id : null, 'two');
    expect(electron.asked[0]).toBe(fileQuestionText({ kind: 'unreadable', name: 'blocked.smstudio' }));
    expect(result).toMatchObject({ status: 'saved', fileName: 'free.smstudio' });
  });

  it('never writes over an opened .json', async () => {
    writeFileSync(at('old.json'), '{}');
    const opened = await open('old.json');
    electron.asked.length = 0;
    expect(await save(opened.id, 'new')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual([`save as ${at('old.smstudio')}`]);
    expect(read('old.json')).toBe('{}');
  });

  it('opens a file of the former extension and saves it beside it, leaving it untouched', async () => {
    writeFileSync(at('Show.pixelmap'), 'former');
    const opened = await open('Show.pixelmap');
    electron.asked.length = 0;
    electron.save.push(at('Show.smstudio'));
    expect(await save(opened.id, 'new')).toMatchObject({ status: 'saved', fileName: 'Show.smstudio' });
    expect(electron.asked).toEqual([`save as ${at('Show.smstudio')}`]);
    expect(read('Show.smstudio')).toBe('new');
    expect(read('Show.pixelmap')).toBe('former');
  });

  it('keeps what a binding has seen when the file is opened again and the question is cancelled', async () => {
    writeFileSync(at('two.smstudio'), 'seen');
    const bound = await open('two.smstudio');
    writeFileSync(at('two.smstudio'), 'changed elsewhere');
    await open('two.smstudio');
    electron.answers.push('cancel');
    expect(await save(bound.id, 'mine')).toEqual({ status: 'cancelled' });
    expect(read('two.smstudio')).toBe('changed elsewhere');
  });

  it('compares the file with what the page is based on, not with what was read last', async () => {
    writeFileSync(at('stale.smstudio'), 'old');
    const opened = await open('stale.smstudio');
    await save(opened.id, 'newer');
    // A page restored from an autosave that was not updated by that save
    revisions.set(opened.id, opened.revision);
    electron.asked.length = 0;
    electron.answers.push('cancel');
    expect(await save(opened.id, 'old again')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual([fileQuestionText({ kind: 'changed', name: 'stale.smstudio' })]);
    expect(read('stale.smstudio')).toBe('newer');
  });

  it('writes through a link, which stays a link', async (context) => {
    writeFileSync(at('target.smstudio'), 'one');
    try {
      symlinkSync(at('target.smstudio'), at('link.smstudio'), 'file');
    } catch {
      // Windows without the right to make links
      context.skip();
    }
    const opened = await open('link.smstudio');
    expect(await save(opened.id, 'two')).toMatchObject({ status: 'saved', fileName: 'link.smstudio' });
    expect(lstatSync(at('link.smstudio')).isSymbolicLink()).toBe(true);
    expect(read('target.smstudio')).toBe('two');
  });

  it('does not replace a read-only file', async () => {
    writeFileSync(at('locked.smstudio'), 'keep');
    const opened = await open('locked.smstudio');
    chmodSync(at('locked.smstudio'), 0o444);
    electron.asked.length = 0;
    electron.answers.push('cancel');
    expect(await save(opened.id, 'new')).toEqual({ status: 'cancelled' });
    expect(electron.asked).toEqual([expect.stringContaining('"locked.smstudio" could not be written. ')]);
    expect(read('locked.smstudio')).toBe('keep');
    expect(statSync(at('locked.smstudio')).mode & 0o200).toBe(0);
    chmodSync(at('locked.smstudio'), 0o644);
  });

  it('refuses requests that are not a project', async () => {
    for (const request of [
      null,
      { id: null, suggestedName: 'a.png', data: Buffer.from('x'), saveAs: false },
      { id: null, suggestedName: 'a.smstudio', data: 'x', saveAs: false },
      { id: null, suggestedName: 'a.smstudio', data: Buffer.from('x') },
    ]) {
      expect(await call<SaveProjectResult>(CHANNELS.saveProject, request)).toMatchObject({ status: 'error' });
    }
  });

  it('reads only what it was asked for by an id or the system, never a path of the page', async () => {
    expect(await call(CHANNELS.readProject, at('old.json'))).toEqual({ status: 'none' });
    expect(await call(CHANNELS.openDroppedProject, 'relative.smstudio')).toEqual({ status: 'none' });
    queueExternalProject(at('two.smstudio'));
    expect(await call(CHANNELS.takeExternalProject)).toMatchObject({ status: 'opened', fileName: 'two.smstudio' });
    expect(await call(CHANNELS.takeExternalProject)).toEqual({ status: 'none' });
  });
});
