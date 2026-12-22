/** Rules of a numeric text field. `null` or a missing bound means no limit on that side. */
export interface NumberRules {
  min?: number | null;
  max?: number | null;
  /** Accept only whole numbers. */
  integer: boolean;
}

/**
 * What typing `text` into a numeric field means:
 * - `ok`: a valid number, commit it
 * - `clamped`: a number above the maximum, commit the maximum and tell the user (`limit` is the bound)
 * - `error`: nothing is committed; `message` is the short reason shown in the field (the text is reverted on blur)
 *
 * A value below the minimum is an error, not a clamp: while someone types "192" the first digit "1" is below
 * a minimum of 16, and snapping it would make typing impossible.
 */
export type NumberCheck =
  | { kind: 'ok'; value: number }
  | { kind: 'clamped'; value: number; limit: 'max' }
  | { kind: 'error'; message: string };

const OVERFLOW_MESSAGE = 'Number too large';

/**
 * Reason for a number input whose text the browser rejected (its value is then an empty string, which must not
 * be reported as "Required"). The rejected text is not readable, so it is judged from the text before it: after
 * a long exponent such as "1e30" one more digit overflows ("1e309"), anything else is just not a number.
 */
export function describeBadInput(previousText: string): string {
  return /[eE]\+?\d{2,}$/.test(previousText) ? OVERFLOW_MESSAGE : 'Not a number';
}

export function validateNumberInput(text: string, rules: NumberRules): NumberCheck {
  if (text.trim() === '') return { kind: 'error', message: 'Required' };
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) {
    // "1e999" and a 400-digit number overflow to Infinity; the word "Infinity" and letters are not numbers
    return { kind: 'error', message: Number.isNaN(parsed) || !/\d/.test(text) ? 'Not a number' : OVERFLOW_MESSAGE };
  }
  const { min, max } = rules;
  if (min != null && parsed < min) return { kind: 'error', message: `min ${min}` };
  if (max != null && parsed > max) {
    // A fractional overshoot of a whole-number field is clamped to the whole maximum too
    return { kind: 'clamped', value: max, limit: 'max' };
  }
  if (rules.integer && !Number.isInteger(parsed)) return { kind: 'error', message: 'Whole number' };
  return { kind: 'ok', value: parsed };
}

/** The number a step starts from: the typed text when it can be committed as it is, else the committed value. */
export function getStepBase(text: string | null, value: number, rules: NumberRules): number {
  const typed = text === null ? null : validateNumberInput(text, rules);
  return typed?.kind === 'ok' ? typed.value : value;
}

function countDecimals(n: number): number {
  const match = /(?:\.(\d+))?(?:e([+-]\d+))?$/.exec(String(n));
  return Math.max(0, (match?.[1]?.length ?? 0) - Number(match?.[2] ?? 0));
}

/**
 * Result of the stepper buttons and arrow keys: `delta` added to `base`, limited to the bounds, so a value that
 * is already out of range steps into it. Rounded to the decimals of the operands: 1.1 + 1 must not give 2.1000000000000001.
 */
export function stepNumber(base: number, delta: number, rules: NumberRules): number {
  const decimals = rules.integer ? 0 : Math.min(100, Math.max(countDecimals(base), countDecimals(delta)));
  let next = Number((base + delta).toFixed(decimals));
  if (rules.min != null) next = Math.max(rules.min, next);
  if (rules.max != null) next = Math.min(rules.max, next);
  return next;
}

/**
 * True for an error short enough to stand left of the stepper buttons ("Required", "min 16"), so they stay
 * usable while the text is empty or too small. Longer messages take the buttons' place.
 */
export function fitsBesideStepper(message: string): boolean {
  return message.length <= 8;
}

/** Step of Shift + arrow key and Shift + click. */
export const BIG_STEP = 10;

/** The step a key press asks for (ArrowUp/ArrowDown), or null when the key is not a step. */
export function getKeyStep(e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): number | null {
  if ((e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.ctrlKey || e.metaKey || e.altKey) return null;
  const amount = e.shiftKey ? BIG_STEP : 1;
  return e.key === 'ArrowUp' ? amount : -amount;
}

/** Short notice for a clamped value, shown in place of the unit for a moment. */
export function clampNotice(limit: number): string {
  return `max ${limit}`;
}
