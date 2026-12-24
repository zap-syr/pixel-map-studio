/**
 * The question before the window closes with unsaved changes. The page says whether there are any and does the
 * saving, the dialog is the system's. A page that crashed or hangs never keeps the window open.
 */
import { app, dialog, ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import type { ClosingHandlers } from '../src/types/desktop.ts';
import { CHANNELS } from './channels.ts';
import { CLOSE_BUTTONS, closeAnswer, closeQuestion, parseCloseState } from './closeDecision.ts';

/** How long the page has to say that it has begun a step; the step itself may wait for the user. */
const START_TIMEOUT_MS = 5000;
const GONE = Symbol('the page does not answer');

function runStep(window: BrowserWindow, step: keyof ClosingHandlers): Promise<unknown> {
  const contents = window.webContents;
  if (contents.isDestroyed() || contents.isCrashed()) return Promise.resolve(GONE);
  return new Promise((resolve) => {
    const done = (result: unknown) => {
      clearTimeout(timer);
      ipcMain.removeListener(CHANNELS.closeStarted, onStarted);
      ipcMain.removeListener(CHANNELS.closeReply, onReply);
      if (!contents.isDestroyed()) contents.removeListener('render-process-gone', onGone);
      resolve(result);
    };
    const onStarted = (event: IpcMainEvent) => {
      if (event.sender === contents) clearTimeout(timer);
    };
    const onReply = (event: IpcMainEvent, result: unknown) => {
      if (event.sender === contents) done(result);
    };
    const onGone = () => done(GONE);
    const timer = setTimeout(() => done(GONE), START_TIMEOUT_MS);
    ipcMain.on(CHANNELS.closeStarted, onStarted);
    ipcMain.on(CHANNELS.closeReply, onReply);
    contents.on('render-process-gone', onGone);
    contents.send(CHANNELS.closeStep, step);
  });
}

function bringToFront(window: BrowserWindow): void {
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
}

/** Whether the window may close now. */
export async function confirmClose(window: BrowserWindow): Promise<boolean> {
  // No answer, or a page without a project: nothing to ask about, the autosave stays
  const state = parseCloseState(await runStep(window, 'check'));
  if (!state?.unsaved || window.isDestroyed()) return true;

  bringToFront(window);
  const { response } = await dialog.showMessageBox(window, {
    type: 'warning',
    ...closeQuestion(state.name),
    buttons: CLOSE_BUTTONS,
    defaultId: 0,
    cancelId: CLOSE_BUTTONS.length - 1,
    noLink: true,
  });
  const answer = closeAnswer(response);
  if (answer === 'cancel' || window.isDestroyed()) return false;
  if (answer === 'save') return (await runStep(window, 'save')) === true;

  // The window goes at once: what the page does to the project now is not to be watched
  window.hide();
  const discarded = (await runStep(window, 'discard')) === true;
  if (!discarded && !window.isDestroyed()) window.show();
  return discarded;
}
