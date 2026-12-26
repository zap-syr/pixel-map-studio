import { describe, expect, it } from 'vitest';
import type { ProjectData } from '../types/project';
import {
  bindAutosaveFile, describeAutosaveError, isNewlyLeftBehind, nextAutosaveWarning, readSavedState, tryAutosave,
} from './autosave';
import { createNewProject } from './newProject';
import { overviewMap } from './outputMap/testFixtures';

function failingStorage(error: unknown): Pick<Storage, 'setItem'> {
  return {
    setItem: () => {
      throw error;
    },
  };
}

describe('describeAutosaveError', () => {
  it('recognizes a full storage by name and by legacy code', () => {
    expect(describeAutosaveError(new DOMException('full', 'QuotaExceededError'))).toContain('storage is full');
    expect(describeAutosaveError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' })).toContain('storage is full');
    expect(describeAutosaveError({ code: 22 })).toContain('storage is full');
  });

  it('recognizes blocked storage and oversized projects', () => {
    expect(describeAutosaveError(new DOMException('blocked', 'SecurityError'))).toContain('blocks');
    expect(describeAutosaveError(new RangeError('Invalid string length'))).toContain('too large');
  });

  it('falls back to a generic reason', () => {
    expect(describeAutosaveError(new Error('x'))).toContain('not available');
    expect(describeAutosaveError('weird')).toContain('not available');
    expect(describeAutosaveError(null)).toContain('not available');
  });
});

describe('tryAutosave', () => {
  it('stores the serialized project', () => {
    const stored = new Map<string, string>();
    const result = tryAutosave({ setItem: (k, v) => void stored.set(k, v) }, 'key', () => '{"a":1}');
    expect(result).toEqual({ ok: true });
    expect(stored.get('key')).toBe('{"a":1}');
  });

  it('reports a quota failure instead of throwing', () => {
    const result = tryAutosave(failingStorage(new DOMException('full', 'QuotaExceededError')), 'key', () => '{}');
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toContain('storage is full');
  });

  it('reports a serialization failure instead of throwing', () => {
    const result = tryAutosave({ setItem: () => undefined }, 'key', () => {
      throw new RangeError('Invalid string length');
    });
    expect(result).toEqual({ ok: false, reason: 'The project is too large to store' });
  });
});

describe('the file of the project in the autosave', () => {
  const plain: ProjectData = createNewProject();
  const newer: ProjectData = { ...plain, outputMaps: [overviewMap()] };
  const ref = (id: string) => ({ id, name: `${id}.smstudio`, revision: '1' });
  /** What one tab writes: the whole autosave, over whatever was there. */
  const write = (data: ProjectData, id: string) =>
    JSON.parse(JSON.stringify({ savedKey: 'k', ...bindAutosaveFile(data, ref(id)) })) as Record<string, unknown>;

  it('keeps the file of a newer version where an older app does not look, and reads both back', () => {
    const old = write(plain, 'a');
    const next = write(newer, 'b');
    expect(Object.keys(old)).toEqual(['savedKey', 'file']);
    // 1.1.0 reads `file` alone
    expect(Object.keys(next)).toEqual(['savedKey', 'newerFile']);
    expect(readSavedState(old)).toEqual({ savedKey: 'k', file: ref('a'), unchecked: ref('a') });
    expect(readSavedState(next)).toEqual({ savedKey: 'k', file: ref('b'), unchecked: ref('b') });
  });

  it('keeps the file of a project with cabling there too, as that app would drop the cabling', () => {
    const { cabling } = plain;
    const wired = write({ ...plain, cabling: { ...cabling, supply: { ...cabling.supply, voltage: 120 } } }, 'b');
    expect(Object.keys(wired)).toEqual(['savedKey', 'newerFile']);
  });

  it('follows the version of the last write, back and forth and between tabs', () => {
    for (const writes of [
      [write(newer, 'a'), write(plain, 'a')],
      [write(plain, 'a'), write(newer, 'a')],
      [write(newer, 'first tab'), write(plain, 'second tab')],
      [write(plain, 'first tab'), write(newer, 'second tab')],
    ]) {
      const last = writes[writes.length - 1]!;
      expect(readSavedState(last).file).toEqual(last.file ?? last.newerFile);
    }
  });

  it('asks for a place where the app was on another file, or on none, since the autosave', () => {
    const autosave = write(plain, 'a');
    const left = { ...ref('a'), repaired: true };
    for (const bound of [{ id: 'b' }, { id: null }]) {
      expect(readSavedState(autosave, bound)).toEqual({ savedKey: 'k', file: left, unchecked: left });
    }
    // The same file, and nothing noted (an older version, or a browser): no question
    for (const bound of [{ id: 'a' }, null, undefined]) {
      expect(readSavedState(autosave, bound).file).toEqual(ref('a'));
    }
    expect(readSavedState({ savedKey: null }, { id: 'b' }).file).toBeUndefined();
  });

  it('says once that an earlier state was restored', () => {
    const autosave = write(plain, 'a');
    expect(isNewlyLeftBehind(autosave, { id: 'b' })).toBe(true);
    // A normal start: the same file, nothing noted, or no file at all
    for (const bound of [{ id: 'a' }, null, undefined]) expect(isNewlyLeftBehind(autosave, bound)).toBe(false);
    expect(isNewlyLeftBehind({ savedKey: null }, { id: 'b' })).toBe(false);
    // What the restored project stores carries the mark: the start after it says nothing
    const next = JSON.parse(JSON.stringify(bindAutosaveFile(plain, readSavedState(autosave, { id: 'b' }).file)));
    expect(isNewlyLeftBehind(next, { id: 'b' })).toBe(false);
  });

  it('stores no file where there is none, as in a browser', () => {
    const stored = JSON.stringify({ savedKey: 'k', ...bindAutosaveFile(newer, undefined) });
    expect(stored).toBe('{"savedKey":"k"}');
    expect(readSavedState(JSON.parse(stored))).toEqual({ savedKey: 'k', file: undefined });
  });
});

describe('nextAutosaveWarning', () => {
  it('keeps the warning until an attempt succeeds', () => {
    const failed = tryAutosave(failingStorage({ name: 'QuotaExceededError' }), 'key', () => '{}');
    expect(nextAutosaveWarning(failed)).toContain('storage is full');
    expect(nextAutosaveWarning({ ok: true })).toBeNull();
  });
});
