/**
 * The question before the window closes with unsaved changes. The page says whether there are any and does the
 * saving, the dialog is the system's. A page that crashed never keeps the window open; a busy one is waited for
 * as long as the user says.
 */
import { app, ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import type { ClosingHandlers } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import {
  BUSY_BUTTONS,
  BUSY_QUESTION,
  CLOSE_BUTTONS,
  closeAnswer,
  closeQuestion,
  parseCloseState,
} from './closeDecision.ts';
import { messageBox } from './dialogs.ts';

/** How long the page may take before the user is asked whether to go on waiting. */
export const BUSY_TIMEOUT_MS = 5000;
/** The page crashed, or the user would not wait for it. */
export const GONE = Symbol('the page does not answer');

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
 * For a page that stops answering in the middle of a step: the returned function, for a second press of the close
 * button, asks whether to go on waiting. A page that recovers takes the question back, and is then never destroyed
 * here: closing goes on with its own questions.
 */
export function watchHung(window: BrowserWindow): () => Promise<void> {
  let hung = false;
  let question: AbortController | null = null;
  window.on('unresponsive', () => {
    hung = true;
  });
  window.on('responsive', () => {
    hung = false;
    question?.abort();
  });
  return async () => {
    if (!hung || question) return;
    question = new AbortController();
    const wait = await askToWait(window, question.signal);
    question = null;
    if (!wait && hung && !window.isDestroyed()) window.destroy();
  };
}

/**
 * Sends `send` to the page and waits for `reply`. Without `started`, the page has to reply within the time limit;
 * with it, only to say in that time that it has begun, as the step itself may wait for the user.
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
      ipcMain.removeListener(reply, onReply);
      if (started) ipcMain.removeListener(started, onStarted);
      if (!contents.isDestroyed()) contents.removeListener('render-process-gone', onGone);
      resolve(result);
    };
    const onStarted = (event: IpcMainEvent) => {
      if (event.sender !== contents) return;
      begun = true;
      stopClock();
    };
    const onReply = (event: IpcMainEvent, result: unknown) => {
      if (event.sender === contents) done(result);
    };
    const onGone = () => done(GONE);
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
    arm();
    send();
  });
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
  const state = parseCloseState(checked);
  if (!state) return 'blank';
  if (!state.unsaved || window.isDestroyed()) return 'close';

  bringToFront(window);
  const { response } = await messageBox(window, {
    type: 'warning',
    ...closeQuestion(state.name, state.lost),
    buttons: CLOSE_BUTTONS,
    defaultId: 0,
    cancelId: CLOSE_BUTTONS.length - 1,
    noLink: true,
  });
  const answer = closeAnswer(response);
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
