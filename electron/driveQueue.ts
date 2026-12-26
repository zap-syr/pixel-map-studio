/**
 * Calls on drives and shares that may not answer (pure). Such a call holds one of the four threads of the file
 * system (in the process of the file calls, see fileCalls.ts) until the system gives up, after 20 s or more:
 * saving must never wait for one.
 */
import { posix, win32 } from 'node:path';

/** Two threads stay free. */
const MAX_PENDING = 2;
/**
 * A call that fails sooner has been answered: a server that is on says within milliseconds that it has no such share,
 * with the same error as one that is off says after 20 s.
 */
const SLOW_MS = 2000;

export type FileTrouble = 'gone' | 'unreachable';

const GONE = new Set(['ENOENT', 'ENOTDIR']);
/** What a drive or share that does not answer says; Windows says UNKNOWN for most of them. */
const UNREACHABLE = new Set([
  'UNKNOWN', 'ENETUNREACH', 'EHOSTUNREACH', 'EHOSTDOWN', 'ENETDOWN', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET',
  'ECONNABORTED', 'ENOTCONN', 'ENXIO', 'ENODEV', 'EIO',
]);

/** Undefined for an error of a file that is there, such as a missing permission. */
export function troubleOf(err: unknown): FileTrouble | undefined {
  const code = (err as NodeJS.ErrnoException).code ?? '';
  if (GONE.has(code)) return 'gone';
  return UNREACHABLE.has(code) ? 'unreachable' : undefined;
}

/** What stops answering as one: a server with all its shares, a drive, a volume of macOS. */
export function rootOf(path: string, windows: boolean): string {
  const shared = windows ? /^[\\/]{2}([^\\/]+)/.exec(path)?.[1] : /^\/volumes\/([^/]+)/i.exec(path)?.[1];
  if (shared) return `${windows ? '\\\\' : '/volumes/'}${shared.toLowerCase()}`;
  return (windows ? win32 : posix).parse(path).root.toLowerCase();
}

export const isShare = (root: string) => root.startsWith('\\\\') || root.startsWith('/volumes/');

export interface DriveTask<T> {
  /** The same key asks the same: a second asking gets the answer of the first. */
  key: string;
  /** See `rootOf`; one call at a time is made of each. */
  root: string;
  /** A look of the menu: only one runs, and it waits behind what the user has asked for. */
  check?: boolean;
  /** `lost`: the file could not be reached. */
  work: () => Promise<{ value: T; lost: boolean }>;
  /** What one that waits for a drive that did not answer gets, instead of waiting as long again. */
  lost: () => T;
}

interface Job {
  root: string;
  check: boolean;
  run: () => void;
  giveUp: () => void;
}

export function createDriveQueue(max = MAX_PENDING, now: () => number = () => performance.now()) {
  let waiting: Job[] = [];
  /** The roots a call is made of now. */
  const busy = new Set<string>();
  let checking = false;
  const asked = new Map<string, Promise<unknown>>();

  /** What the user asked for first, then the looks at local drives, which answer at once. */
  const next = (): Job | undefined => {
    const ready = waiting.filter((job) => !busy.has(job.root) && !(job.check && checking));
    return ready.find((job) => !job.check) ?? ready.find((job) => !isShare(job.root)) ?? ready[0];
  };

  const pump = () => {
    for (let job = next(); job && busy.size < max; job = next()) {
      const started = job;
      waiting = waiting.filter((other) => other !== started);
      started.run();
    }
  };

  return function ask<T>({ key, root, check = false, work, lost }: DriveTask<T>): Promise<T> {
    const known = asked.get(key);
    if (known) return known as Promise<T>;
    const answer = new Promise<T>((resolve, reject) => {
      const done = (unreached: boolean) => {
        busy.delete(root);
        if (check) checking = false;
        if (unreached) {
          const same = waiting.filter((job) => job.root === root);
          waiting = waiting.filter((job) => job.root !== root);
          for (const job of same) job.giveUp();
        }
        pump();
      };
      waiting.push({
        root,
        check,
        giveUp: () => resolve(lost()),
        run: () => {
          busy.add(root);
          if (check) checking = true;
          const since = now();
          work().then(
            (result) => {
              resolve(result.value);
              done(result.lost && now() - since >= SLOW_MS);
            },
            (err) => {
              reject(err);
              done(false);
            },
          );
        },
      });
    });
    asked.set(key, answer);
    const forget = () => asked.delete(key);
    answer.then(forget, forget);
    pump();
    return answer;
  };
}
