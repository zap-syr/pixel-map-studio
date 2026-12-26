/**
 * What the desktop app asks of the File menu from outside: commands of the system menu, files to open and the
 * steps of closing the window. In a browser nothing of it happens.
 */
import { useEffect, type RefObject } from 'react';
import { isEdit, isViewOrHelp } from '../lib/appCommands';
import { runEditFrom } from '../store/editStore';
import type { FileCommandId } from '../lib/fileCommands';
import { getDesktop } from '../lib/platform';
import { isTextEntry, leaveField } from '../lib/domFocus';
import { runViewCommandFrom } from '../store/viewCommands';
import type { ClosingHandlers, OpenResult } from '../types/desktop';

export interface DesktopFileActions {
  command: (id: FileCommandId) => void;
  /** A file the system asked to open; `read` gives it, which may take a while. */
  external: (name: string | undefined, read: () => Promise<OpenResult>) => void;
  /**
   * The window is being closed. Waits until no save, no file dialog and no New or Open of the menu is waiting for
   * its file.
   */
  settled: () => Promise<void>;
  state: ClosingHandlers['check'];
  ask: ClosingHandlers['ask'];
  save: ClosingHandlers['save'];
  discard: ClosingHandlers['discard'];
}

/** A field that is committed on leaving it, and a save that has just ended, need a moment to reach the state. */
const COMMIT_WAIT_MS = 50;
const commit = () => new Promise<void>((resolve) => setTimeout(resolve, COMMIT_WAIT_MS));

/** `actions` holds the handlers of the last render. */
export function useDesktopFiles(actions: RefObject<DesktopFileActions>) {
  useEffect(() => {
    const desktop = getDesktop();
    if (!desktop) return;
    // The system menu has one channel: what is not of File goes where the menu bar would send it
    desktop.onCommand((id) => {
      if (isViewOrHelp(id)) runViewCommandFrom('menu', id);
      else if (isEdit(id)) runEditFrom('menu', id);
      else actions.current.command(id);
    });
    desktop.onClosing({
      check: async () => {
        // What is half typed counts
        const active = document.activeElement;
        if (active instanceof HTMLElement && isTextEntry(active)) leaveField(active);
        await actions.current.settled();
        await commit();
        return actions.current.state();
      },
      ask: () => actions.current.ask(),
      save: () => actions.current.save(),
      discard: () => actions.current.discard(),
    });
    desktop.onExternalProject((name) => actions.current.external(name, desktop.takeExternalProject));
    return () => {
      desktop.onCommand(null);
      desktop.onClosing(null);
      desktop.onExternalProject(null);
    };
  }, [actions]);
}
