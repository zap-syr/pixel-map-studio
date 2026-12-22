/**
 * Debounced "only the latest request counts" scheduler for slow builds (the PDF preview). A new request
 * aborts the running one, so its result is never delivered.
 */

export interface LatestRunnerOptions<I, O> {
  run: (input: I, signal: AbortSignal) => Promise<O>;
  onResult: (output: O) => void;
  onError: (error: unknown) => void;
}

export interface LatestRunner<I, O> {
  /** Replaces whatever is waiting or running with a run of `input` after `delayMs`. */
  request: (input: I, delayMs: number) => void;
  /** Drops the current request; waiting `flush` calls are rejected with an AbortError. */
  cancel: () => void;
  /**
   * The output of the latest request: starts a delayed run at once, follows newer requests made while waiting,
   * and runs again when the latest run failed.
   */
  flush: () => Promise<O>;
}

export function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function createAbortError(): Error {
  const error = new Error('The operation was cancelled');
  error.name = 'AbortError';
  return error;
}

interface Waiter<O> {
  resolve: (output: O) => void;
  reject: (error: unknown) => void;
}

export function createLatestRunner<I, O>({ run, onResult, onError }: LatestRunnerOptions<I, O>): LatestRunner<I, O> {
  let latest: { input: I } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | null = null;
  let done: { output: O } | null = null;
  let waiters: Waiter<O>[] = [];

  const stop = () => {
    clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    controller = null;
  };

  const takeWaiters = () => {
    const taken = waiters;
    waiters = [];
    return taken;
  };

  const start = () => {
    if (!latest) return;
    clearTimeout(timer);
    timer = undefined;
    const current = new AbortController();
    controller = current;
    run(latest.input, current.signal).then(
      (output) => {
        if (controller !== current) return;
        controller = null;
        done = { output };
        onResult(output);
        for (const w of takeWaiters()) w.resolve(output);
      },
      (error: unknown) => {
        if (controller !== current) return;
        controller = null;
        onError(error);
        for (const w of takeWaiters()) w.reject(error);
      },
    );
  };

  return {
    request(input, delayMs) {
      stop();
      latest = { input };
      done = null;
      timer = setTimeout(start, delayMs);
    },
    cancel() {
      stop();
      latest = null;
      done = null;
      for (const w of takeWaiters()) w.reject(createAbortError());
    },
    flush() {
      if (done) return Promise.resolve(done.output);
      if (!latest) return Promise.reject(createAbortError());
      const promise = new Promise<O>((resolve, reject) => waiters.push({ resolve, reject }));
      if (!controller) start();
      return promise;
    },
  };
}
