import { afterEach, describe, expect, it, vi } from 'vitest';
import { within } from './within';

afterEach(() => {
  vi.useRealTimers();
});

describe('within', () => {
  it('gives what arrives in time, and its failure', async () => {
    expect(await within(Promise.resolve(1), 100)).toBe(1);
    await expect(within(Promise.reject(new Error('no')), 100)).rejects.toThrow('no');
  });

  it('stops waiting for what never arrives', async () => {
    vi.useFakeTimers();
    const result = within(new Promise<number>(() => {}), 100);
    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toBeUndefined();
  });
});
