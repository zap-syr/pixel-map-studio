import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { closeAnswer, closeQuestion, parseCloseState } from './closeDecision.ts';
import { createRegistry, hashOf, parseDocuments, saveStep, type DocumentEntry } from './documents.ts';
import { macMenu } from './menu.ts';
import { projectFromArgv } from './openRequest.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number, path = resolve(`p${n}.pixelmap`)): DocumentEntry => ({ id: id(n), path });

describe('document registry', () => {
  it('gives a path for its own ids only', () => {
    const registry = createRegistry([entry(1)]);
    expect(registry.get(id(1))?.path).toBe(resolve('p1.pixelmap'));
    for (const other of [id(2), resolve('p1.pixelmap'), 'constructor', 1, null]) {
      expect(registry.get(other)).toBeUndefined();
    }
  });

  it('forgets what was used longest ago', () => {
    const registry = createRegistry([entry(1), entry(2)], 2);
    registry.put(entry(1, resolve('moved.pixelmap')));
    registry.put(entry(3));
    expect(registry.list().map((e) => e.id)).toEqual([id(1), id(3)]);
    expect(registry.get(id(1))?.path).toBe(resolve('moved.pixelmap'));
  });

  it('takes only sound entries from a stored list', () => {
    const good = entry(1);
    const text = JSON.stringify([good, { ...good, id: 'x' }, { ...good, path: 'relative.pixelmap' }, null, 'x']);
    expect(parseDocuments(text)).toEqual([good]);
    expect(parseDocuments('{')).toEqual([]);
    expect(parseDocuments('{}')).toEqual([]);
  });
});

describe('saveStep', () => {
  /** A file and the hash of the content the project is based on. */
  const file = { path: resolve('p1.pixelmap'), hash: 'h1' };

  it('writes over the file only when it holds what was last seen', () => {
    expect(saveStep(file, false, { hash: 'h1' })).toBe('write');
    expect(saveStep(file, false, { hash: 'other' })).toBe('changed');
    expect(saveStep(file, false, 'missing')).toBe('missing');
    expect(saveStep(file, false, 'unreadable')).toBe('unreadable');
  });

  it('asks for a place without a file, for Save as and for a .json', () => {
    expect(saveStep(undefined, false, null)).toBe('dialog');
    expect(saveStep(file, true, { hash: 'h1' })).toBe('dialog');
    expect(saveStep({ path: resolve('old.json'), hash: 'h2' }, false, { hash: 'h2' })).toBe('dialog');
  });

  it('compares content, not dates', () => {
    expect(hashOf(Buffer.from('a'))).toBe(hashOf(new Uint8Array([97])));
    expect(hashOf(Buffer.from('a'))).not.toBe(hashOf(Buffer.from('b')));
  });
});

describe('projectFromArgv', () => {
  const cwd = resolve('work');

  it('takes the first project file, resolved against the folder of that start', () => {
    const argv = ['app.exe', '--allow-file-access', 'My \u0428\u043e\u0443 v2.pixelmap', 'second.pixelmap'];
    expect(projectFromArgv(argv, cwd)).toBe(resolve(cwd, 'My \u0428\u043e\u0443 v2.pixelmap'));
    const full = resolve('other dir', 'A.PIXELMAP');
    expect(projectFromArgv(['app.exe', full], cwd)).toBe(full);
  });

  it('passes over the program, switches and other files', () => {
    expect(projectFromArgv(['x.pixelmap'], cwd)).toBeNull();
    expect(projectFromArgv(['app.exe', '--user-data-dir=d.pixelmap', '.', 'a.json', 5], cwd)).toBeNull();
    expect(projectFromArgv(undefined, cwd)).toBeNull();
  });
});

describe('closing', () => {
  it('saves by the first button and cancels by every unknown one', () => {
    expect([0, 1, 2, -1].map(closeAnswer)).toEqual(['save', 'discard', 'cancel', 'cancel']);
    expect(closeQuestion('Arena tour').message).toBe('Do you want to save the changes to "Arena tour"?');
  });

  it('asks nothing when the page gives no sound answer', () => {
    expect(parseCloseState({ unsaved: true, name: 'A' })).toEqual({ unsaved: true, name: 'A', lost: false });
    expect(parseCloseState({ unsaved: true, name: 'A', lost: true })?.lost).toBe(true);
    expect(closeQuestion('A', true).detail).toContain('the whole project may be lost');
    for (const reply of [null, undefined, 'x', {}, { unsaved: 'yes', name: 'A' }]) {
      expect(parseCloseState(reply)).toBeNull();
    }
  });
});

describe('macOS menu', () => {
  it('has a File menu with the commands of the menu in the window and no Exit', () => {
    const run = vi.fn();
    const file = macMenu(run)[1];
    const items = file?.submenu as Electron.MenuItemConstructorOptions[];
    expect(file?.label).toBe('File');
    expect(items.map((item) => item.label ?? '|')).toEqual([
      'New project',
      'Open...',
      'Add from file...',
      '|',
      'Save',
      'Save as...',
      '|',
      'Export PDF...',
    ]);
    expect(items.map((item) => item.accelerator).filter(Boolean)).toEqual([
      'CmdOrCtrl+N',
      'CmdOrCtrl+O',
      'CmdOrCtrl+S',
      'CmdOrCtrl+Shift+S',
    ]);
    const click = items[5]?.click as (() => void) | undefined;
    click?.();
    expect(run).toHaveBeenCalledWith('saveAs');
  });
});
