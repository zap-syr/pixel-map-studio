import { describe, expect, it, vi } from 'vitest';
import { createOneAtATime, whenFree } from './oneAtATime';

describe('whenFree', () => {
  it('runs at once when nothing is in the way, else once it no longer is', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    let busy = false;
    whenFree(() => busy, run, 100);
    expect(run).toHaveBeenCalledTimes(1);
    busy = true;
    whenFree(() => busy, run, 100);
    vi.advanceTimersByTime(300);
    expect(run).toHaveBeenCalledTimes(1);
    busy = false;
    vi.advanceTimersByTime(100);
    expect(run).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});

describe('createOneAtATime', () => {
  it('ignores a second start until the first has ended', async () => {
    const step = createOneAtATime();
    let answer: (value: string) => void = () => {};
    const first = vi.fn();
    const second = vi.fn(async () => 'second');
    step.run(() => new Promise<string>((resolve) => (answer = resolve)), first);
    step.run(second, first);
    expect([step.running(), second.mock.calls.length]).toEqual([true, 0]);
    answer('first');
    await vi.waitFor(() => expect(first).toHaveBeenCalledExactlyOnceWith('first'));
    expect(step.running()).toBe(false);
  });

  it('is free again for what follows the step', async () => {
    const step = createOneAtATime();
    const seen: boolean[] = [];
    step.run(
      async () => 1,
      () => seen.push(step.running()),
    );
    await vi.waitFor(() => expect(seen).toEqual([false]));
  });
});
