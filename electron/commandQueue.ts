/**
 * Commands of the macOS menu on their way to the page (pure). A window that was just made takes a while: the command
 * that asked for it waits until the page listens and the window is shown, as a file dialog needs both.
 */
import type { CommandId } from '../src/lib/appCommands.ts';

/** A file from the system takes their place: it would replace what they are about to show. */
const replacesProject = (id: CommandId): boolean => id === 'new' || id === 'open';

/** With no window these make one; every other command for the page needs the window that is there. */
export const worksWithoutWindow = (id: CommandId): boolean => replacesProject(id) || id === 'settings';

export function createCommandQueue(send: (id: CommandId) => void) {
  /** One at a time: of commands chosen while waiting, the last one counts. */
  let waiting: CommandId | null = null;
  let listening = false;
  let shown = false;

  const deliver = () => {
    if (!listening || !shown || waiting === null) return;
    const id = waiting;
    waiting = null;
    send(id);
  };

  return {
    run(id: CommandId): void {
      waiting = id;
      deliver();
    },
    /** A file the system asks to open takes the place of a held New or Open, which would replace it. */
    fileFromSystem(): void {
      if (waiting !== null && replacesProject(waiting)) waiting = null;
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
