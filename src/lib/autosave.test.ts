import { describe, expect, it } from 'vitest';
import { describeAutosaveError, nextAutosaveWarning, tryAutosave } from './autosave';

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

describe('nextAutosaveWarning', () => {
  it('keeps the warning until an attempt succeeds', () => {
    const failed = tryAutosave(failingStorage({ name: 'QuotaExceededError' }), 'key', () => '{}');
    expect(nextAutosaveWarning(failed)).toContain('storage is full');
    expect(nextAutosaveWarning({ ok: true })).toBeNull();
  });
});
