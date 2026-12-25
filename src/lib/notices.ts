/** Which of the messages under the top bar is shown (pure). */

interface Notice {
  kind: 'error' | 'warning' | 'info';
  /** Disappears by itself. */
  brief?: boolean;
}

/** A hint never takes the place of an error or warning that stays until it is dismissed. */
export function withHint<T extends Notice>(current: T | null, hint: T): T {
  return current && current.kind !== 'info' && !current.brief ? current : hint;
}
