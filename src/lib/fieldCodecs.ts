/**
 * How a number field writes and reads its number (pure): plain, a length in meters or in feet and inches, or a
 * value shown in another unit than the one it is stored in. Values and bounds are always the stored ones.
 */
import {
  BIG_STEP,
  clampNotice,
  isGroupedText,
  stepNumber,
  validateNumberInput,
  type NumberCheck,
  type NumberRules,
} from './numberInput';
import {
  KG_PER_LB,
  M_PER_FOOT,
  M_PER_INCH,
  formatFeet,
  hasLengthMark,
  parseLength,
  toInches,
  trimConversion,
  type Units,
} from './units';

export interface NumberCodec {
  /** Behind the number; absent when the marks are part of the text. */
  suffix?: string;
  format: (value: number) => string;
  check: (text: string, rules: NumberRules) => NumberCheck;
  /** What is said when a value was clamped to `max`. */
  notice: (max: number) => string;
  /** What `amount` presses of an arrow key or stepper button (1 or BIG_STEP, negative for down) make of `base`. */
  step: (base: number, amount: number, rules: NumberRules) => number;
  /** Where a step starts from a committed value. */
  base: (value: number) => number;
  /** The number that is on screen, for assistive technology. */
  shown: (value: number) => number;
  /** Whether two values are the same one to the reader. */
  same: (a: number, b: number) => boolean;
  /**
   * A value that is only shown rounded: typing what it already reads must not replace it with the rounded one.
   */
  keepsOriginal: boolean;
  /**
   * The text to put in place of a clamped entry at once; null keeps what is being typed, for a text whose unit
   * mark may still be to come (`600"` passes through 600).
   */
  clampedText: (max: number) => string | null;
  /** Whether a text that was left in the field takes the whole edit back. */
  rejects: (text: string, rules: NumberRules) => boolean;
}

const clamp = (value: number, { min, max }: NumberRules): number =>
  Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));

export function plainCodec(digits?: number, step = 1): NumberCodec {
  const format = (value: number) => String(digits === undefined ? value : +value.toFixed(digits));
  return {
    format,
    check: validateNumberInput,
    notice: clampNotice,
    step: (base, amount, rules) => stepNumber(base, amount * step, rules),
    base: (value) => Number(format(value)),
    shown: (value) => Number(format(value)),
    same: (a, b) => a === b,
    keepsOriginal: false,
    clampedText: String,
    rejects: isGroupedText,
  };
}

/** A length stored in meters. In metric a bare number is meters, as ever, and feet and inches are taken too. */
export function lengthCodec(units: Units, digits?: number, step = 1): NumberCodec {
  if (units === 'metric') {
    const plain = plainCodec(digits, step);
    return {
      ...plain,
      suffix: 'm',
      clampedText: () => null,
      check: (text, rules) => {
        if (!hasLengthMark(text)) return validateNumberInput(text, rules);
        const length = parseLength(text, units);
        if (length.kind === 'error') return length;
        if (rules.min != null && length.meters < rules.min) return { kind: 'error', message: `min ${rules.min}` };
        if (rules.max != null && length.meters > rules.max) return { kind: 'clamped', value: rules.max, limit: 'max' };
        return { kind: 'ok', value: length.meters };
      },
      rejects: (text, rules) => {
        if (!hasLengthMark(text)) return isGroupedText(text);
        const length = parseLength(text, units);
        return length.kind === 'error' || (rules.min != null && length.meters < rules.min);
      },
    };
  }

  const check = (text: string, rules: NumberRules): NumberCheck => {
    const length = parseLength(text, units);
    if (length.kind === 'error') return length;
    // Bounds are compared as they read, so that the shown form of a bound can be typed
    const inches = toInches(length.meters);
    if (rules.min != null && (inches < toInches(rules.min) || (rules.min > 0 && length.meters <= 0))) {
      return { kind: 'error', message: `min ${formatFeet(rules.min)}` };
    }
    if (rules.max != null && inches > toInches(rules.max)) return { kind: 'clamped', value: rules.max, limit: 'max' };
    return { kind: 'ok', value: clamp(length.meters, rules) };
  };

  return {
    format: formatFeet,
    check,
    notice: (max) => `max ${formatFeet(max)}`,
    step: (base, amount, rules) => {
      // One inch, a foot with Shift
      const inches = toInches(base) + Math.sign(amount) * (Math.abs(amount) >= BIG_STEP ? 12 : 1);
      return clamp(trimConversion(inches * M_PER_INCH), rules);
    },
    base: (value) => value,
    shown: (value) => +(value / M_PER_FOOT).toFixed(3),
    same: (a, b) => formatFeet(a) === formatFeet(b),
    keepsOriginal: true,
    clampedText: () => null,
    rejects: (text, rules) => check(text, rules).kind === 'error',
  };
}

/**
 * A codec whose typed and stepped values are rounded before they are stored. A value that is put back (Escape,
 * typing what was there) does not pass through it, so it stays exactly as it was.
 */
export function roundedCodec(codec: NumberCodec, round: (value: number) => number): NumberCodec {
  return {
    ...codec,
    check: (text, rules) => {
      const result = codec.check(text, rules);
      return result.kind === 'error' ? result : { ...result, value: round(result.value) };
    },
    step: (base, amount, rules) => round(codec.step(base, amount, rules)),
  };
}

/** A value shown in a unit of `factor` stored ones, to `digits` decimals. */
export function scaledCodec(factor: number, digits: number, suffix: string): NumberCodec {
  const plain = plainCodec(digits);
  const show = (value: number) => +(value / factor).toFixed(digits);
  const scale = 10 ** digits;
  // The bounds as they can be typed: inside the stored ones
  const shownRules = ({ min, max, integer }: NumberRules): NumberRules => ({
    min: min == null ? min : Math.ceil((min / factor) * scale - 1e-6) / scale,
    max: max == null ? max : Math.floor((max / factor) * scale + 1e-6) / scale,
    integer,
  });
  const stored = (value: number) => trimConversion(value * factor);
  const format = (value: number) => String(show(value));
  return {
    ...plain,
    suffix,
    format,
    check: (text, rules) => {
      const result = validateNumberInput(text, shownRules(rules));
      return result.kind === 'error' ? result : { ...result, value: stored(result.value) };
    },
    notice: (max) => clampNotice(show(max)),
    step: (base, amount, rules) => stored(stepNumber(show(base), amount, shownRules(rules))),
    base: (value) => value,
    shown: show,
    same: (a, b) => show(a) === show(b),
    keepsOriginal: true,
    clampedText: format,
  };
}

/** A weight stored in kg; in metric the field is a plain one. */
export const weightCodec = (units: Units): NumberCodec =>
  units === 'metric' ? { ...plainCodec(), suffix: 'kg' } : scaledCodec(KG_PER_LB, 1, 'lb');

/** A density stored in px per meter. */
export const densityCodec = (units: Units): NumberCodec =>
  units === 'metric' ? { ...plainCodec(2), suffix: 'px/m' } : scaledCodec(1 / M_PER_FOOT, 2, 'px/ft');
