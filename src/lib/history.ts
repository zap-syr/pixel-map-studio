/**
 * Undo and redo of the project (pure). A step holds the content before and after it; what did not change is the
 * same object in every step, so a step costs little. Whatever leaves the content as it was is no step.
 */
import type { AppPlace } from '../types/app';
import type { Deletion } from './deletion';
import { contentKey, type ProjectContent } from './projectChanges';
import { collectPictures, hydratePictures } from './projectPictures';

export const HISTORY_LIMIT = 100;
/**
 * Data of the pictures and logos that only the history still holds (removed and replaced ones). Each is up to a few
 * MB, so the step limit alone would let a hundred replacements keep hundreds of MB.
 */
export const HISTORY_PICTURE_LIMIT = 200 * 1024 * 1024;

export interface Snapshot {
  content: ProjectContent;
  activeId: string;
  activeCanvasId: string;
  selectedItemIds: string[];
  activeSurfaceId: string;
  activeOutputMapId: string;
  selectedSliceIds: string[];
}

export interface Step {
  before: Snapshot;
  after: Snapshot;
  /** Where the change was made; null when it belongs to no view (the project name, an import). */
  place: AppPlace | null;
  /** What it deleted: the text of the toast, and the list selection to bring back. */
  deletion: Deletion | null;
}

/** Where an action comes from: what belongs together makes one step. */
export interface Stamp {
  /** The event it was dispatched in; 0 for none. */
  tick: number;
  /** A drag, a paint stroke, a held key or one stretch of typing; null for a single command. */
  group: string | null;
  /** One focus of a field, over all its groups. */
  session: string | null;
  /** The field goes back to the value it had when it got the focus. */
  revert: boolean;
  place: AppPlace | null;
}

export const NO_STAMP: Stamp = { tick: 0, group: null, session: null, revert: false, place: null };

interface Mark {
  past: readonly Step[];
  future: readonly Step[];
}

interface OpenStep {
  /** -1 when the step was taken back: only the session is still followed. */
  tick: number;
  group: string | null;
  session: string | null;
  /** The history before the open step. */
  start: Mark;
  /** And before the first step of its field, with the content of that time. */
  sessionStart: Mark & { key: string; content: ProjectContent };
}

export interface History extends Mark {
  /** The newest step while it can still take more actions; null once it is sealed. */
  open: OpenStep | null;
}

export const EMPTY_HISTORY: History = { past: [], future: [], open: null };

/** What weighs in a project: its pictures by id, and the logos of screens and surfaces by their data. */
function heavyData(content: ProjectContent): Array<[string, string]> {
  const logos = [...content.patterns, ...content.surfaces].flatMap(({ customLogoUrl: url }): Array<[string, string]> =>
    url ? [[url, url]] : [],
  );
  return [...collectPictures(content), ...logos];
}

function trim(past: Step[], current: ProjectContent): Step[] {
  let from = Math.max(0, past.length - HISTORY_LIMIT);
  const held = new Set(heavyData(current).map(([id]) => id));
  let size = 0;
  for (let i = past.length - 1; i >= from; i--) {
    for (const [id, data] of heavyData(past[i]!.before.content)) {
      if (held.has(id)) continue;
      held.add(id);
      size += data.length;
    }
    // The newest step stays in any case
    if (size > HISTORY_PICTURE_LIMIT) from = Math.min(i + 1, past.length - 1);
  }
  return from > 0 ? past.slice(from) : past;
}

/** The history after an action that changed the content from `before` to `after`. */
export function recordStep(
  history: History,
  before: Snapshot,
  after: Snapshot,
  stamp: Stamp,
  deletion: Deletion | null,
): History {
  const { open } = history;
  const merges =
    open !== null &&
    ((stamp.tick !== 0 && open.tick === stamp.tick) || (stamp.group !== null && open.group === stamp.group));
  const sameSession = open !== null && stamp.session !== null && open.session === stamp.session;
  const key = contentKey(after.content);
  // Escape takes back everything the field did since it got the focus
  if (stamp.revert && sameSession && open.sessionStart.key === key) {
    return { past: open.sessionStart.past, future: open.sessionStart.future, open: null };
  }

  const start: Mark = merges ? open.start : { past: history.past, future: history.future };
  const sessionStart = sameSession
    ? open.sessionStart
    : { ...start, key: contentKey(before.content), content: before.content };
  const merged = merges ? history.past[history.past.length - 1] : undefined;
  const from = merged?.before ?? before;
  // Back where the step began: nothing was done, and what could be redone still can be
  if (merged && contentKey(from.content) === key) {
    return {
      past: start.past,
      future: start.future,
      open: { tick: -1, group: null, session: stamp.session, start, sessionStart },
    };
  }

  const step: Step = {
    before: from,
    after,
    place: merged ? merged.place : stamp.place,
    deletion: deletion ?? merged?.deletion ?? null,
  };
  return {
    past: trim([...start.past, step], after.content),
    future: [],
    open: { tick: stamp.tick, group: stamp.group, session: stamp.session, start, sessionStart },
  };
}

/** The step to take back, and the history without it; null when there is none. */
export function undoStep(history: History): { step: Step; history: History } | null {
  const step = history.past[history.past.length - 1];
  if (!step) return null;
  return { step, history: { past: history.past.slice(0, -1), future: [step, ...history.future], open: null } };
}

export function redoStep(history: History): { step: Step; history: History } | null {
  const step = history.future[0];
  if (!step) return null;
  return { step, history: { past: [...history.past, step], future: history.future.slice(1), open: null } };
}

/** Puts picture data that was loaded later into every step, so that no undo brings back an empty picture. */
export function hydrateHistory(history: History, stored: ReadonlyMap<string, string>): History {
  const snapshot = (s: Snapshot): Snapshot => ({ ...s, content: hydratePictures(s.content, stored) });
  const step = (s: Step): Step => ({ ...s, before: snapshot(s.before), after: snapshot(s.after) });
  return { past: history.past.map(step), future: history.future.map(step), open: null };
}
