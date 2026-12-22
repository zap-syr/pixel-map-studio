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

/** Short notice for a clamped value, shown in place of the unit for a moment. */
export function clampNotice(limit: number): string {
  return `max ${limit}`;
}
