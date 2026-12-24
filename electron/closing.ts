/**
 * Closing the window with unsaved changes. The page says whether there are any, asks about them and does the
 * saving. A page that crashed never keeps the window open; a busy one is waited for as long as the user says, with
 * a question of the system, as a hung page cannot draw.
 */
import { app, ipcMain, type BrowserWindow, type IpcMainEvent, type WebContents } from 'electron';
import type { ClosingHandlers } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { BUSY_BUTTONS, BUSY_QUESTION, closeAnswer, parseUnsaved } from './closeDecision.ts';
import { messageBox } from './dialogs.ts';

/** How long the page may take before the user is asked whether to go on waiting. */
export const BUSY_TIMEOUT_MS = 5000;
/** The page crashed, or the user would not wait for it. */
export const GONE = Symbol('the page does not answer');

/** Steps that have begun, which may wait for the user: no clock runs for them. Each is here to be given up. */
const begunSteps = new WeakMap<WebContents, () => void>();

/** `signal` closes the question once the page has answered after all. */
export async function askToWait(window: BrowserWindow, signal?: AbortSignal): Promise<boolean> {
  // A sheet of a hidden window is not seen on macOS
  if (!window.isVisible()) window.show();
  const { response } = await messageBox(window, {
    type: 'warning',
    ...BUSY_QUESTION,
    buttons: BUSY_BUTTONS,
    defaultId: 0,
    cancelId: 0,
    noLink: true,
    signal,
  });
  return response === 0;
}

/**
 * Sends `send` to the page and waits for `reply`. Without `started`, the page has to reply within the time limit;
 * with it, only to say in that time that it has begun, as the step itself may wait for the user. A page that is
 * loaded anew has forgotten what it was asked: null, as from a page with nothing to say.
 */
export function askPage(
  window: BrowserWindow,
  { send, reply, started }: { send: () => void; reply: string; started?: string },
): Promise<unknown> {
  const contents = window.webContents;
  if (contents.isDestroyed() || contents.isCrashed()) return Promise.resolve(GONE);
  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let question: AbortController | null = null;
    let over = false;
    let begun = false;
    const stopClock = () => {
      clearTimeout(timer);
      question?.abort();
    };
    const done = (result: unknown) => {
      if (over) return;
      over = true;
      stopClock();
      if (begun) begunSteps.delete(contents);
      ipcMain.removeListener(reply, onReply);
      if (started) ipcMain.removeListener(started, onStarted);
      if (!contents.isDestroyed()) {
        contents.removeListener('render-process-gone', onGone);
        contents.removeListener('did-navigate', onReload);
      }
      resolve(result);
    };
    const onStarted = (event: IpcMainEvent) => {
      if (event.sender !== contents) return;
      begun = true;
      begunSteps.set(contents, onGone);
      stopClock();
    };
    const onReply = (event: IpcMainEvent, result: unknown) => {
      if (event.sender === contents) done(result);
    };
    const onGone = () => done(GONE);
    const onReload = () => done(null);
    const overdue = async () => {
      question = new AbortController();
      const wait = await askToWait(window, question.signal).catch(() => true);
      question = null;
      if (over || begun) return;
      if (wait) arm();
      else done(GONE);
    };
    const arm = () => {
      timer = setTimeout(() => void overdue(), BUSY_TIMEOUT_MS);
    };
    ipcMain.on(reply, onReply);
    if (started) ipcMain.on(started, onStarted);
    contents.on('render-process-gone', onGone);
    contents.on('did-navigate', onReload);
    arm();
    send();
  });
}

/**
 * For a page that stops answering during a step that waits for the user: the returned function, for another press
 * of the close button, sees whether the page still answers. A page that does not is asked about like any busy one;
 * giving it up ends the step as `GONE`.
 */
export function watchSteps(window: BrowserWindow): () => Promise<void> {
  let probing = false;
  return async () => {
    const contents = window.webContents;
    if (probing || !begunSteps.has(contents)) return;
    probing = true;
    const answer = await askPage(window, { send: () => contents.send(CHANNELS.ping), reply: CHANNELS.pong });
    probing = false;
    if (answer === GONE) begunSteps.get(contents)?.();
  };
}

const runStep = (window: BrowserWindow, step: keyof ClosingHandlers): Promise<unknown> =>
  askPage(window, {
    send: () => window.webContents.send(CHANNELS.closeStep, step),
    reply: CHANNELS.closeReply,
    started: CHANNELS.closeStarted,
  });

function bringToFront(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}

/**
 * `gone`: the window closes without waiting for its page any more. `blank`: it closes, its page has no project, so
 * it could not take a file that waits either.
 */
export type CloseOutcome = 'close' | 'blank' | 'stay' | 'gone';

export async function confirmClose(window: BrowserWindow): Promise<CloseOutcome> {
  const checked = await runStep(window, 'check');
  if (checked === GONE) return 'gone';
  // A page without a project: nothing to ask about, the autosave stays
  const unsaved = parseUnsaved(checked);
  if (unsaved === null) return 'blank';
  if (!unsaved || window.isDestroyed()) return 'close';

  bringToFront(window);
  const asked = await runStep(window, 'ask');
  if (asked === GONE) return 'gone';
  const answer = closeAnswer(asked);
  if (answer === 'cancel' || window.isDestroyed()) return 'stay';
  if (answer === 'save') {
    const saved = await runStep(window, 'save');
    return saved === GONE ? 'gone' : saved === true ? 'close' : 'stay';
  }

  // The window goes at once: what the page does to the project now is not to be watched
  window.hide();
  const discarded = await runStep(window, 'discard');
  return discarded === GONE ? 'gone' : 'close';
}
