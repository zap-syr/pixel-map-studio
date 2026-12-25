import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAST_ADD_STORAGE_KEY, loadLastAdd, parseLastAdd, saveLastAdd } from './lastAdd';

const DEFAULTS = { count: 1, width: 3840, height: 2160, refreshHz: 60 };

function stubStorage(text?: string) {
  const items = new Map<string, string>(text === undefined ? [] : [[LAST_ADD_STORAGE_KEY, text]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('last used values of Add outputs', () => {
  it('gives the defaults with nothing or something broken stored', () => {
    for (const value of [null, undefined, 7, 'UHD', [], {}]) expect(parseLastAdd(value)).toEqual(DEFAULTS);
    stubStorage();
    expect(loadLastAdd()).toEqual(DEFAULTS);
    stubStorage('{not json');
    expect(loadLastAdd()).toEqual(DEFAULTS);
  });

  it('gives the defaults when the storage cannot be used', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(loadLastAdd()).toEqual(DEFAULTS);
    expect(() => saveLastAdd(DEFAULTS)).not.toThrow();
  });

  it('keeps a custom size and a fractional rate through saving', () => {
    stubStorage();
    const request = { count: 4, width: 2560, height: 1600, refreshHz: 59.94 };
    saveLastAdd(request);
    expect(loadLastAdd()).toEqual(request);
  });

  it('falls back field by field, the two sides together', () => {
    expect(parseLastAdd({ count: 0, width: 2560, height: 1600, refreshHz: 'fast' })).toEqual({
      count: 1,
      width: 2560,
      height: 1600,
      refreshHz: 60,
    });
    expect(parseLastAdd({ count: 3, width: 2560, height: 2, refreshHz: 50 })).toEqual({
      ...DEFAULTS,
      count: 3,
      refreshHz: 50,
    });
    expect(parseLastAdd({ count: 1000, width: 1e9, height: 1080, refreshHz: -1 })).toEqual(DEFAULTS);
  });
});
