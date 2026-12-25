import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { closeAnswer, parseUnsaved } from './closeDecision.ts';
import {
  createRegistry,
  frameState,
  hashOf,
  isOpenable,
  isProjectFile,
  isWritable,
  parseDocuments,
  saveStep,
  type DocumentEntry,
} from './documents.ts';
import { projectFromArgv } from './openRequest.ts';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number, path = resolve(`p${n}.smstudio`)): DocumentEntry => ({ id: id(n), path });

describe('document registry', () => {
  it('gives a path for its own ids only', () => {
    const registry = createRegistry([entry(1)]);
    expect(registry.get(id(1))?.path).toBe(resolve('p1.smstudio'));
    for (const other of [id(2), resolve('p1.smstudio'), 'constructor', 1, null]) {
      expect(registry.get(other)).toBeUndefined();
    }
  });

  it('forgets what was used longest ago', () => {
    const registry = createRegistry([entry(1), entry(2)], 2);
    registry.put(entry(1, resolve('moved.smstudio')));
    registry.put(entry(3));
    expect(registry.list().map((e) => e.id)).toEqual([id(1), id(3)]);
    expect(registry.get(id(1))?.path).toBe(resolve('moved.smstudio'));
  });

  it('takes only sound entries from a stored list', () => {
    const good = entry(1);
    const text = JSON.stringify([good, { ...good, id: 'x' }, { ...good, path: 'relative.smstudio' }, null, 'x']);
    expect(parseDocuments(text)).toEqual([good]);
    expect(parseDocuments('{')).toEqual([]);
    expect(parseDocuments('{}')).toEqual([]);
  });

  it('tells the window of macOS what to show of the project', () => {
    const registry = createRegistry([entry(1)]);
    expect(frameState(registry, true, id(1))).toEqual({ edited: true, path: resolve('p1.smstudio') });
    // A new project, an id that is not known and whatever else the page might send: no file
    for (const other of [null, id(2), resolve('p1.smstudio'), undefined]) {
      expect(frameState(registry, false, other)).toEqual({ edited: false, path: '' });
    }
    expect(frameState(registry, 'yes', null).edited).toBe(false);
  });
});

describe('saveStep', () => {
  /** A file and the hash of the content the project is based on. */
  const file = { path: resolve('p1.smstudio'), hash: 'h1' };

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
    const argv = ['app.exe', '--allow-file-access', 'My \u0428\u043e\u0443 v2.smstudio', 'second.smstudio'];
    expect(projectFromArgv(argv, cwd)).toBe(resolve(cwd, 'My \u0428\u043e\u0443 v2.smstudio'));
    const full = resolve('other dir', 'A.SMSTUDIO');
    expect(projectFromArgv(['app.exe', full], cwd)).toBe(full);
  });

  it('takes a file of the former extension too', () => {
    for (const name of ['Show.pixelmap', 'Show.PixelMap', 'Show.smstudio']) {
      expect(projectFromArgv(['app.exe', name], cwd)).toBe(resolve(cwd, name));
    }
  });

  it('writes over a project file only of the present extension, and opens both', () => {
    expect([isWritable('a.smstudio'), isWritable('a.pixelmap'), isWritable('a.json')]).toEqual([true, false, false]);
    expect([isOpenable('a.smstudio'), isOpenable('a.PIXELMAP'), isOpenable('a.json')]).toEqual([true, true, true]);
    expect([isProjectFile('a.pixelmap'), isProjectFile('a.json'), isProjectFile('pixelmap')]).toEqual([true, false, false]);
  });

  it('passes over the program, switches and other files', () => {
    expect(projectFromArgv(['x.smstudio'], cwd)).toBeNull();
    expect(projectFromArgv(['app.exe', '--user-data-dir=d.smstudio', '.', 'a.json', 5], cwd)).toBeNull();
    expect(projectFromArgv(undefined, cwd)).toBeNull();
  });
});

describe('closing', () => {
  it('takes only Save and Don\'t save as answers to act on', () => {
    expect(['save', 'discard', 'cancel', null, undefined, true].map(closeAnswer)).toEqual([
      'save',
      'discard',
      'cancel',
      'cancel',
      'cancel',
      'cancel',
    ]);
  });

  it('asks nothing when the page gives no sound answer', () => {
    expect(parseUnsaved({ unsaved: true })).toBe(true);
    expect(parseUnsaved({ unsaved: false })).toBe(false);
    for (const reply of [null, undefined, 'x', {}, { unsaved: 'yes' }]) expect(parseUnsaved(reply)).toBeNull();
  });
});
