/** For a step that is waited for: what would start a second one, or get in its way, can tell that it runs. */
export function createOneAtATime() {
  let running = false;
  return {
    running: () => running,
    /** Starts `work` unless one is running; `then` may start the next. */
    run<T>(work: () => Promise<T>, then: (result: T) => void): void {
      if (running) return;
      running = true;
      void work()
        .finally(() => {
          running = false;
        })
        .then(then);
    },
  };
}
