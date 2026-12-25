/**
 * Which actions make one step of the history, told by the keyboard and the pointer: the actions of one event, one
 * drag or paint stroke, one held key, and what is typed into a field from its focus to its blur.
 */
import { isTextEntry } from '../lib/domFocus';
import type { Stamp } from '../lib/history';
import { getPlace } from './placeStore';

/** These belong to no view: their undo stays where the user is. */
const NOWHERE: ReadonlySet<string> = new Set(['project/rename', 'project/append']);
/** Never part of what is typed or dragged meanwhile: a file can be read while a field has the focus. */
const STANDALONE: ReadonlySet<string> = new Set(['project/append']);

let tick = 0;
let inTick = false;
/** Counts the fields that got the focus, and the stretches of one field (a held key or stepper button). */
let field = 0;
let part = 0;
let gesture: string | null = null;
let gestures = 0;
let held: string | null = null;
let reverting = false;
let detached = false;
/** Whether something was typed into the focused field since it got the focus, or since its last step by a button. */
let typed = false;
const typedListeners = new Set<() => void>();

const fieldFocused = (): boolean =>
  typeof document !== 'undefined' && document.activeElement instanceof HTMLElement && isTextEntry(document.activeElement);

export function currentStamp(type: string, inField: boolean = fieldFocused()): Stamp {
  if (!inTick) {
    inTick = true;
    tick++;
    queueMicrotask(() => (inTick = false));
  }
  const place = NOWHERE.has(type) ? null : getPlace();
  if (detached || STANDALONE.has(type)) return { tick, group: null, session: null, revert: false, place };
  if (gesture !== null || held !== null) return { tick, group: gesture ?? held, session: null, revert: false, place };
  // A revert on leaving a field still belongs to it
  if (!inField && !reverting) return { tick, group: null, session: null, revert: false, place };
  const session = `field:${field}`;
  return { tick, group: `${session}:${part}:${type}`, session, revert: reverting, place };
}

/** A drag or a paint stroke: one step, and nothing is undone until it ends. */
export function beginGesture(): void {
  gesture = `gesture:${++gestures}`;
}

export function endGesture(): void {
  gesture = null;
}

export const isGesturing = (): boolean => gesture !== null;

/** Runs the actions of a held key: its repeats stay in the step of the first press. */
export function runHeld(repeat: boolean, run: () => void): void {
  if (!repeat) gestures++;
  held = `held:${gestures}`;
  try {
    run();
  } finally {
    held = null;
  }
}

/**
 * For what arrives by itself, as a picture that has been read: a step of its own, whatever the user is doing
 * meanwhile. Merged into a step of typing or dragging, undoing that would take the picture away too.
 */
export function runDetached(run: () => void): void {
  inTick = false;
  detached = true;
  try {
    run();
  } finally {
    detached = false;
    inTick = false;
  }
}

/** Ctrl+Z and Ctrl+Y belong to the focused field only when this is true. */
export const isTyped = (): boolean => typed;

export function subscribeTyped(listener: () => void): () => void {
  typedListeners.add(listener);
  return () => void typedListeners.delete(listener);
}

function setTyped(next: boolean): void {
  if (typed === next) return;
  typed = next;
  typedListeners.forEach((listener) => listener());
}

export const noteTyping = (): void => setTyped(true);

/** The app has written over what was typed (a clamped number), so the browser cannot take it back any more. */
export const forgetTyping = (): void => setTyped(false);

/** A press or release of a stepper button or arrow key in a field: what follows is its own step. */
export function startFieldPart(): void {
  part++;
  // The value was set by the app, so the browser has nothing of the user's to take back
  setTyped(false);
}

/** A field got the focus. */
export function startField(): void {
  field++;
  part = 0;
  setTyped(false);
}

/** The writes of this event put back what the field had when it got the focus. */
export function markRevert(): void {
  reverting = true;
  queueMicrotask(() => (reverting = false));
}

/** Called once at startup. */
export function initHistoryStamp(target: Pick<Window, 'addEventListener'> = window): void {
  target.addEventListener(
    'focusin',
    (e: Event) => {
      if (e.target instanceof HTMLElement && isTextEntry(e.target)) startField();
    },
    true,
  );
  // A new press ends a gesture whose release was never reported
  target.addEventListener('pointerdown', endGesture, true);
  target.addEventListener(
    'input',
    (e: Event) => {
      if (!isBrowserHistory(e) && e.target instanceof HTMLElement && isTextEntry(e.target)) noteTyping();
    },
    true,
  );
  // The undo of the browser is one for the whole page: it must never change a field that does not have the focus
  target.addEventListener(
    'beforeinput',
    (e: Event) => {
      if (isBrowserHistory(e) && e.target !== document.activeElement) e.preventDefault();
    },
    true,
  );
}

const isBrowserHistory = (e: Event): boolean => (e as InputEvent).inputType?.startsWith('history') === true;
