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

/** Digits with at most one decimal comma or point, and an optional sign and exponent. No group separators. */
const NUMBER_TEXT = /^[+-]?(\d+([.,]\d*)?|[.,]\d+)(e[+-]?\d+)?$/i;
/** A comma and exactly three zeros is a thousands group ("25,000"): nobody types a decimal that way. */
const COMMA_THOUSANDS = /,000(?!\d)/;

/**
 * Whether a text looks like one number written with group separators: "1,000", "1,000.5", "1 000". Typed key by
 * key, its first digits have been committed already, so the whole edit has to be undone.
 */
export function isGroupedText(text: string): boolean {
  const trimmed = text.trim();
  return COMMA_THOUSANDS.test(trimmed) || /\d[\s.,']\d+[\s.,']\d|\d\s+\d|\d'\d/.test(trimmed);
}

/**
 * The number a field text means: one comma or point is the decimal separator, whatever the locale of the browser.
 * NaN for anything else, so that "25,000" or "1 000" can never become a different number silently.
 */
export function parseNumberText(text: string): number {
  const trimmed = text.trim();
  if (!NUMBER_TEXT.test(trimmed) || COMMA_THOUSANDS.test(trimmed)) return Number.NaN;
  return Number(trimmed.replace(',', '.'));
}

export function validateNumberInput(text: string, rules: NumberRules): NumberCheck {
  const trimmed = text.trim();
  if (trimmed === '') return { kind: 'error', message: 'Required' };
  const parsed = parseNumberText(trimmed);
  if (Number.isNaN(parsed)) return { kind: 'error', message: 'Not a number' };
  // "1e999" and a 400-digit number overflow to Infinity
  if (!Number.isFinite(parsed)) return { kind: 'error', message: 'Number too large' };
  const { min, max } = rules;
  // A whole-number field takes no separator at all, not even "2,0" (above the maximum it is clamped instead)
  if (rules.integer && /[.,]/.test(trimmed) && !(max != null && parsed > max)) {
    return { kind: 'error', message: 'Whole number' };
  }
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

/**
 * What a field writes in place of a clamped entry that was left as typed, or null. `pending` is the text of the
 * clamped value, null once the field was left or entered again; `shown` is what the value reads now, so a change of
 * the value or of the unit meanwhile drops the write.
 */
export function getDueWrite(pending: string | null, shown: string, typed: string): string | null {
  return pending !== null && pending === shown && pending !== typed ? pending : null;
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
