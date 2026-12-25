/**
 * Which actions make one step of the history, told by the keyboard and the pointer: the actions of one event, one
 * drag or paint stroke, one held key, and what is typed into a field from its focus to its blur.
 */
import { isTextEntry } from '../lib/domFocus';
import type { Stamp } from '../lib/history';
import { getPlace } from './placeStore';

/** These belong to no view: their undo stays where the user is. */
const NOWHERE: ReadonlySet<string> = new Set(['project/rename', 'project/append']);

let tick = 0;
let inTick = false;
/** Counts the fields that got the focus, and the stretches of one field (a held key or stepper button). */
let field = 0;
let part = 0;
let gesture: string | null = null;
let gestures = 0;
let held: string | null = null;
let reverting = false;

const fieldFocused = (): boolean =>
  typeof document !== 'undefined' && document.activeElement instanceof HTMLElement && isTextEntry(document.activeElement);

export function currentStamp(type: string, inField: boolean = fieldFocused()): Stamp {
  if (!inTick) {
    inTick = true;
    tick++;
    queueMicrotask(() => (inTick = false));
  }
  const place = NOWHERE.has(type) ? null : getPlace();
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

/** A press or release of a stepper button or arrow key in a field: what follows is its own step. */
export function startFieldPart(): void {
  part++;
}

/** A field got the focus. */
export function startField(): void {
  field++;
  part = 0;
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
}
