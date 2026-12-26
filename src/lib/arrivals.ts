/**
 * Files on their way: asked for from the recent files or by the system, and not taken yet (pure). Reading one can
 * take long, so what happens later wins over it.
 */
export function createArrivals<T>() {
  let asked = 0;
  /** Up to this one, everything that was asked for has been overtaken. */
  let overtaken = 0;
  let waiting: T | null = null;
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
          waiting = file;
        },
      };
    },
    /** The user did something that wins over every file asked for so far, arrived or not. */
    drop(): void {
      overtaken = asked;
      waiting = null;
    },
    /** The file that arrived and waits for its turn. */
    waiting: (): T | null => waiting,
    /** Another answer for the same file, or null once it is taken. */
    hold(file: T | null): void {
      waiting = file;
    },
  };
}
