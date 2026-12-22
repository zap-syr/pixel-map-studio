import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLatestRunner, isAbortError } from './latestRunner';

interface Job {
  input: string;
  signal: AbortSignal;
  resolve: (output: string) => void;
  reject: (error: unknown) => void;
}

function setup() {
  const jobs: Job[] = [];
  const onResult = vi.fn();
  const onError = vi.fn();
  const runner = createLatestRunner<string, string>({
    run: (input, signal) => new Promise((resolve, reject) => jobs.push({ input, signal, resolve, reject })),
    onResult,
    onError,
  });
  return { jobs, onResult, onError, runner };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createLatestRunner', () => {
  it('debounces: only the last of quick requests runs', async () => {
    const { jobs, runner } = setup();
    runner.request('a', 300);
    await vi.advanceTimersByTimeAsync(200);
    runner.request('ab', 300);
    await vi.advanceTimersByTimeAsync(299);
    expect(jobs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(jobs.map((j) => j.input)).toEqual(['ab']);
  });

  it('aborts a running job and drops its late result', async () => {
    const { jobs, onResult, runner } = setup();
    runner.request('old', 0);
    await vi.advanceTimersByTimeAsync(0);
    runner.request('new', 0);
    expect(jobs[0]?.signal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(0);
    jobs[1]?.resolve('NEW');
    jobs[0]?.resolve('OLD');
    await vi.advanceTimersByTimeAsync(0);
    expect(onResult.mock.calls).toEqual([['NEW']]);
  });

  it('flush skips the delay and follows a newer request', async () => {
    const { jobs, runner } = setup();
    runner.request('a', 1000);
    const flushed = runner.flush();
    expect(jobs.map((j) => j.input)).toEqual(['a']);
    runner.request('b', 0);
    await vi.advanceTimersByTimeAsync(0);
    jobs[1]?.resolve('B');
    await expect(flushed).resolves.toBe('B');
  });

  it('flush reuses a finished result without running again', async () => {
    const { jobs, runner } = setup();
    runner.request('a', 0);
    await vi.advanceTimersByTimeAsync(0);
    jobs[0]?.resolve('A');
    await vi.advanceTimersByTimeAsync(0);
    await expect(runner.flush()).resolves.toBe('A');
    expect(jobs).toHaveLength(1);
  });

  it('reports an error and lets flush try again', async () => {
    const { jobs, onError, runner } = setup();
    runner.request('a', 0);
    await vi.advanceTimersByTimeAsync(0);
    jobs[0]?.reject(new Error('boom'));
    await vi.advanceTimersByTimeAsync(0);
    expect(onError).toHaveBeenCalledOnce();
    const flushed = runner.flush();
    expect(jobs).toHaveLength(2);
    jobs[1]?.resolve('A');
    await expect(flushed).resolves.toBe('A');
  });

  it('cancel aborts the job and rejects waiting flushes', async () => {
    const { jobs, onResult, onError, runner } = setup();
    runner.request('a', 0);
    const flushed = runner.flush().catch((e: unknown) => isAbortError(e));
    runner.cancel();
    await expect(flushed).resolves.toBe(true);
    expect(jobs[0]?.signal.aborted).toBe(true);
    jobs[0]?.resolve('A');
    await vi.advanceTimersByTimeAsync(0);
    expect(onResult).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    await expect(runner.flush()).rejects.toThrow('cancelled');
  });
});
