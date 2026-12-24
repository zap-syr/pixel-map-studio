/**
 * What opens under the pointer or under a key that is still going (a dialog, the focused File button) must not
 * take what belongs to the action before it: the second click of a double click, a held or repeated key (pure).
 */

/** Longer than the pause of a double click or a double press, shorter than it takes to read and aim. */
export const ARM_MS = 400;

/** `ownPress`: the click sequence this click belongs to began here, not before this opened. */
export function isStrayClick({ sinceOpenMs, clicks, ownPress }: { sinceOpenMs: number; clicks: number; ownPress: boolean }) {
  return sinceOpenMs < ARM_MS || (clicks > 1 && !ownPress);
}

/** What a dialog remembers of the mouse presses made on it. */
export interface PressMemory {
  /** The click sequence going on began after the dialog had opened. */
  own: boolean;
  /** The button is down from a press that was stray itself. */
  stray: boolean;
}

export const NO_PRESS: PressMemory = { own: false, stray: false };

/**
 * A press or a click on a dialog: whether to swallow it, and what to remember. A press that was stray takes its
 * click with it, however late the button is let go. `clicks` is 0 for a click made by a key.
 */
export function judgeMouse(
  memory: PressMemory,
  { down, sinceOpenMs, clicks }: { down: boolean; sinceOpenMs: number; clicks: number },
): { stray: boolean; memory: PressMemory } {
  const own = down && clicks === 1 ? sinceOpenMs >= ARM_MS : memory.own;
  const stray = isStrayClick({ sinceOpenMs, clicks, ownPress: own });
  if (down) return { stray, memory: { own, stray } };
  return { stray: stray || (clicks > 0 && memory.stray), memory: { own, stray: false } };
}

/** Only Enter and Space press things; every other key passes. */
export function isStrayKey({ sinceOpenMs, key, repeat }: { sinceOpenMs: number; key: string; repeat: boolean }) {
  return (key === 'Enter' || key === ' ') && (repeat || sinceOpenMs < ARM_MS);
}
