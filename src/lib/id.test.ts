import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomId } from './id';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('randomId', () => {
  it('works without randomUUID, as over plain http', () => {
    const { getRandomValues } = crypto;
    vi.stubGlobal('crypto', { getRandomValues: getRandomValues.bind(crypto) });
    const ids = Array.from({ length: 50 }, randomId);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
