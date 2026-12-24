/**
 * Commands of the macOS menu on their way to the page (pure). A window that was just made takes a while: the command
 * that asked for it waits until the page listens and the window is shown, as a file dialog needs both.
 */
import type { FileCommandId } from '../src/lib/fileCommands.ts';

/** With no window these make one; every other command needs the project that is in it. */
export const worksWithoutWindow = (id: FileCommandId): boolean => id === 'new' || id === 'open';

export function createCommandQueue(send: (id: FileCommandId) => void) {
  /** One at a time: of commands chosen while waiting, the last one counts. */
  let waiting: FileCommandId | null = null;
  let listening = false;
  let shown = false;

  const deliver = () => {
    if (!listening || !shown || waiting === null) return;
    const id = waiting;
    waiting = null;
    send(id);
  };

  return {
    run(id: FileCommandId): void {
      waiting = id;
      deliver();
    },
    /** A file the system asks to open takes the place of a held New or Open, which would replace it. */
    fileFromSystem(): void {
      if (waiting !== null && worksWithoutWindow(waiting)) waiting = null;
    },
    pageListens(): void {
      listening = true;
      deliver();
    },
    /** The page is loaded anew and has to say again that it listens. */
    pageGone(): void {
      listening = false;
    },
    windowShown(): void {
      shown = true;
      deliver();
    },
    windowClosed(): void {
      waiting = null;
      listening = false;
      shown = false;
    },
  };
}
