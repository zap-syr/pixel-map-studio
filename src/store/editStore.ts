/**
 * The commands of the Edit menu, for the menu bar, the keys and the system menu alike. What they act on is told
 * from outside React: the history by the edit controller, the current list or canvas by the view on screen.
 */
import { isHistoryCommand, type EditCommandId } from '../lib/appCommands';
import { isTextEntry } from '../lib/domFocus';
import { getEditState as computeEditState, type EditState, type EditTarget } from '../lib/editState';
import type { Deletion } from '../lib/deletion';
import { createCommandGate } from '../lib/fileCommands';
import type { Step } from '../lib/history';
import { runTextCommand } from '../lib/textEditing';
import type { EditMenuState } from '../types/desktop';
import { isGesturing } from './historyStamp';

export interface EditHistory {
  undoStep: Step | null;
  redoStep: Step | null;
  /** `keyboard`: the focus may go to what comes back. With `deletionId` only when that step is the newest. */
  undo: (keyboard: boolean, deletionId?: number) => void;
  redo: () => void;
}

/** Null when the focus is not on something of its own (a canvas row acts on its canvas, not on the view). */
type Resolver = (focus: Element | null) => EditTarget | null;

let history: EditHistory | null = null;
const viewTargets = new Set<Resolver>();
const rowTargets = new Set<Resolver>();
/** What had the focus when the menu was opened: the menu takes it away. */
let captured: Element | null = null;
const listeners = new Set<() => void>();
const noticeListeners = new Set<(text: string) => void>();
const undoneListeners = new Set<(deletion: Deletion, keyboard: boolean) => void>();
/** One press of a key must not run its command twice on macOS (see createCommandGate). */
const passes = createCommandGate();

const notify = () => listeners.forEach((listener) => listener());

export function subscribeEdit(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** What the commands say when they cannot do as asked. */
export function onEditNotice(listener: (text: string) => void): () => void {
  noticeListeners.add(listener);
  return () => void noticeListeners.delete(listener);
}

export function setEditHistory(next: EditHistory | null): void {
  history = next;
  notify();
}

/** What an undo brought back of a deletion, after it has been drawn. */
export function onDeletionUndone(listener: (deletion: Deletion, keyboard: boolean) => void): () => void {
  undoneListeners.add(listener);
  return () => void undoneListeners.delete(listener);
}

export function deletionUndone(deletion: Deletion, keyboard: boolean): void {
  undoneListeners.forEach((listener) => listener(deletion, keyboard));
}

/** The Undo of the toast: the same step as Edit > Undo. */
export function undoDeletionStep(keyboard: boolean, deletionId: number): void {
  history?.undo(keyboard, deletionId);
}

export function addEditTarget(resolve: Resolver, kind: 'view' | 'row' = 'view'): () => void {
  const targets = kind === 'row' ? rowTargets : viewTargets;
  targets.add(resolve);
  notify();
  return () => {
    targets.delete(resolve);
    notify();
  };
}

/** After a render of a view: what it can do may have changed. */
export const editTargetChanged = notify;

export function setEditFocus(focus: Element | null): void {
  captured = focus;
}

export const editFocus = (): Element | null =>
  captured?.isConnected ? captured : typeof document === 'undefined' ? null : document.activeElement;

export function getEditTarget(focus: Element | null = editFocus()): EditTarget | null {
  for (const resolve of [...rowTargets, ...viewTargets]) {
    const target = resolve(focus);
    if (target) return target;
  }
  return null;
}

const isTextFocus = (focus: Element | null): focus is HTMLElement =>
  typeof HTMLElement !== 'undefined' && focus instanceof HTMLElement && isTextEntry(focus);

function dialogKind(): 'none' | 'pdf' | 'other' {
  if (typeof document === 'undefined') return 'none';
  if (document.querySelector('[aria-modal="true"]:not([data-pdf-dialog])')) return 'other';
  return document.querySelector('[data-pdf-dialog]') ? 'pdf' : 'none';
}

export function getEditState(focus: Element | null = editFocus()): EditState {
  return computeEditState({
    text: isTextFocus(focus),
    dialog: dialogKind(),
    gesture: isGesturing(),
    undoStep: history?.undoStep ?? null,
    redoStep: history?.redoStep ?? null,
    target: getEditTarget(focus),
  });
}

/** For the system menu of macOS, which is told rather than asked. */
export function getEditMenuState(): EditMenuState {
  // What the focus is on now: the system menu takes nothing away from it
  const focus = document.activeElement;
  const { undo, redo, duplicate, delete: remove, selectAll } = getEditState(focus);
  const text = isTextFocus(focus);
  // In a text field "Delete" takes text, not screens
  return { text, undo, redo, duplicate, delete: remove, selectAll, canvas: !text && getEditTarget(focus)?.canvas === true };
}

export function runEdit(id: EditCommandId, keyboard = false): void {
  const focus = editFocus();
  if (isTextFocus(focus)) {
    runTextCommand(id, focus, () => {
      const keys = /mac/i.test(navigator.platform) ? 'Cmd+V' : 'Ctrl+V';
      noticeListeners.forEach((listener) => listener(`Press ${keys} to paste`));
    });
    return;
  }
  if (!getEditState(focus)[id]) return;
  if (isHistoryCommand(id)) {
    if (id === 'undo') history?.undo(keyboard);
    else history?.redo();
  } else if (id === 'duplicate' || id === 'delete' || id === 'selectAll') getEditTarget(focus)?.[id]?.();
}

/** A key the page has handled by itself: the same press from the system menu is dropped. */
export function claimEditKey(id: EditCommandId): void {
  passes(id, 'key', performance.now());
}

/** A command from a key (`key`) or from the system menu (`menu`). */
export function runEditFrom(from: 'key' | 'menu', id: EditCommandId): void {
  if (passes(id, from, performance.now())) runEdit(id, from === 'key');
}
