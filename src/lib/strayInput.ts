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

/** Only Enter and Space press things; every other key passes. */
export function isStrayKey({ sinceOpenMs, key, repeat }: { sinceOpenMs: number; key: string; repeat: boolean }) {
  return (key === 'Enter' || key === ' ') && (repeat || sinceOpenMs < ARM_MS);
}
