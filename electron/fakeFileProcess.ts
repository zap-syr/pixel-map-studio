/**
 * For tests: stands in for the utility process of the file calls and makes the calls in the test's own process, so
 * that a test can put its own `stat` in place. The messages are copied, as between processes.
 */
import { answer, type FileRequest } from './fileOps.ts';
import type { FileProcess } from './fileCalls.ts';

export function fakeFileProcess(): FileProcess {
  const listeners: ((reply: unknown) => void)[] = [];
  return {
    postMessage(message) {
      void answer(structuredClone(message) as FileRequest).then((reply) => {
        for (const listener of listeners) listener(structuredClone(reply));
      });
    },
    on(event: string, listener: (reply: unknown) => void) {
      if (event === 'message') listeners.push(listener);
    },
    kill() {},
  };
}
