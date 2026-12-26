/**
 * Every call on a file or folder of the user is made in a process of its own, never here. A drive or share that
 * does not answer holds a thread of the file system for 20 s and more, and a quit of the process that made the
 * call waits for it before the storage of the page is closed: a start in that time finds the storage locked and
 * shows an empty app. The process of the calls is simply ended instead.
 */
import { join } from 'node:path';
import { utilityProcess } from 'electron';
import type { FileOps, FileReply, FileRequest } from './fileOps.ts';

/** What is used of a utility process. */
export interface FileProcess {
  postMessage(message: unknown): void;
  on(event: 'message', listener: (reply: unknown) => void): unknown;
  on(event: 'exit', listener: () => void): unknown;
  kill(): unknown;
}

interface Pending {
  writes: boolean;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/** Not one of the codes of a drive that does not answer: nothing is known about the file. */
const ended = () => Object.assign(new Error('The process of the file calls ended'), { code: 'ENOWORKER' });

export function createFileCalls(spawn: () => FileProcess) {
  let child: FileProcess | null = null;
  let stopped = false;
  let last = 0;
  const pending = new Map<number, Pending>();
  let idle: (() => void)[] = [];

  const writing = () => [...pending.values()].some((call) => call.writes);
  const tellIdle = () => {
    if (writing()) return;
    for (const done of idle) done();
    idle = [];
  };

  /** What it had not answered fails; the next call starts another one. */
  const lost = (gone: FileProcess) => {
    if (child !== gone) return;
    child = null;
    const calls = [...pending.values()];
    pending.clear();
    for (const call of calls) call.reject(ended());
    tellIdle();
  };

  const start = (): FileProcess => {
    const made = spawn();
    made.on('message', (message) => {
      const reply = message as FileReply;
      const call = pending.get(reply.id);
      if (!call) return;
      pending.delete(reply.id);
      if ('error' in reply) call.reject(Object.assign(new Error(reply.error.message), { code: reply.error.code }));
      else call.resolve(reply.value);
      tellIdle();
    });
    made.on('exit', () => lost(made));
    return made;
  };

  function call<K extends keyof FileOps>(op: K, ...args: Parameters<FileOps[K]>): Promise<Awaited<ReturnType<FileOps[K]>>> {
    return new Promise((resolve, reject) => {
      if (stopped) {
        reject(ended());
        return;
      }
      child ??= start();
      const request: FileRequest = { id: ++last, op, args };
      pending.set(request.id, { writes: op === 'write', resolve: resolve as (value: unknown) => void, reject });
      child.postMessage(request);
    });
  }

  return {
    call,
    /** A file of the user is being written. */
    writing,
    /** Resolves once no file is being written, or after `limit` ms. */
    written(limit: number): Promise<void> {
      if (!writing()) return Promise.resolve();
      return new Promise((resolve) => {
        const timer = setTimeout(resolve, limit);
        idle.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    },
    /** For the quit: the process is ended, whatever its calls wait for, and no other is started. */
    stop(): void {
      stopped = true;
      const running = child;
      if (!running) return;
      lost(running);
      running.kill();
    },
  };
}

export const userFiles = createFileCalls(() =>
  utilityProcess.fork(join(__dirname, 'fileWorker.cjs'), [], { serviceName: 'ScreenMap Studio files' }),
);
