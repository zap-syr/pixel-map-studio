/**
 * Files on their way: asked for from the recent files or by the system, and not taken yet (pure). Reading one can
 * take long, so what replaces the project later wins over it.
 */
export function createArrivals<T>() {
  let asked = 0;
  /** Up to this one, everything that was asked for has been overtaken. */
  let overtaken = 0;
  let waiting: { file: T; order: number } | null = null;
  return {
    /** A file is asked for. */
    ask() {
      const order = ++asked;
      return {
        order,
        /** Its answer is there: false when something later has won over it. */
        stands: () => order > overtaken,
        /** It is the file to take next: what was asked before it is out. */
        arrive(file: T): void {
          overtaken = order - 1;
          waiting = { file, order };
        },
      };
    },
    /** Taken when the user does something, which may replace the project later: every file asked for until now. */
    mark: (): number => asked,
    /** The project was replaced by what was done at `mark`: what was asked for until then is out, arrived or not. */
    overtake(mark: number): void {
      overtaken = Math.max(overtaken, mark);
      if (waiting && waiting.order <= mark) waiting = null;
    },
    /** The file that arrived and waits for its turn. */
    waiting: (): T | null => waiting?.file ?? null,
    /** The mark of that file: what was asked for before it loses to it. */
    waitingOrder: (): number => waiting?.order ?? 0,
    /** Another answer for the same file, or null once it is taken. */
    hold(file: T | null): void {
      waiting = file === null || waiting === null ? null : { file, order: waiting.order };
    },
  };
}
