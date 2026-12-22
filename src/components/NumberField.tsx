import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  clampNotice,
  describeBadInput,
  fitsBesideStepper,
  getKeyStep,
  getStepBase,
  stepNumber,
  validateNumberInput,
} from '../lib/numberInput';
import { leaveField } from '../lib/domFocus';
import NumberStepper from './ui/NumberStepper';
import Tooltip from './ui/Tooltip';
import { fieldClass, labelClass, noSpinnerClass } from './ui/styles';

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Smallest accepted value (default: 1); null means no lower bound (e.g. for offsets). */
  min?: number | null;
  /** Largest accepted value; a larger number is clamped to it with a short notice. Missing or null means no limit. */
  max?: number | null;
  /** Accept only whole numbers (default: true). */
  integer?: boolean;
  suffix?: string;
  /** Small label-less variant for overlays (the label is used as aria-label). */
  compact?: boolean;
  /** Full-size field whose visible label is provided by the caller (the label is used as aria-label). */
  labelHidden?: boolean;
  /** Decimals shown for a value that is not typed in (a calculated one); the value itself is not rounded. */
  digits?: number;
  /** What one press of a stepper button or arrow key adds (default: 1). */
  step?: number;
  disabled?: boolean;
  /** Tooltip of the label. */
  hint?: string;
  /** Start and end of one edit (focus to blur). */
  onFocus?: () => void;
  onBlur?: () => void;
}

/** How long the "max N" notice replaces the unit after a value was clamped. */
const NOTICE_MS = 2000;

/**
 * Numeric input that keeps its own text state, so an empty or partially typed value never reaches the app
 * state. Only valid numbers within the bounds are committed; a number above `max` is clamped and the field says
 * so for a moment. An invalid entry (empty, below `min`, decimals in a whole-number field) turns the border red
 * with a short reason, and the text goes back to the current value on blur. Messages take the place of the unit
 * inside the field, so nothing around the field moves. Stepper buttons and arrow keys commit at once; Escape
 * goes back to the value the field had when it got the focus.
 */
export default function NumberField({
  label,
  value,
  onChange,
  min = 1,
  max = null,
  integer = true,
  suffix,
  compact = false,
  labelHidden = false,
  digits,
  step: stepSize = 1,
  disabled = false,
  hint,
  onFocus,
  onBlur,
}: NumberFieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageId = useId();
  const show = (n: number) => String(digits === undefined ? n : +n.toFixed(digits));
  const shown = show(value);
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // The same notice text can come twice in a row; the tick restarts the timer for each clamp
  const [noticeTick, setNoticeTick] = useState(0);
  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, noticeTick]);

  // The browser rejected the typed text (for example "1e999"): the input then reports an empty value, which is
  // not "Required". Holds the reason until the text changes again.
  const [badInput, setBadInput] = useState<string | null>(null);

  const handleChange = (input: HTMLInputElement) => {
    const next = input.value;
    setBadInput(input.validity.badInput ? describeBadInput(text) : null);
    setText(next);
    const check = validateNumberInput(next, { min, max, integer });
    // Typing on makes an old clamp notice obsolete
    if (check.kind !== 'clamped') setNotice(null);
    if (check.kind === 'ok') {
      onChange(check.value);
    } else if (check.kind === 'clamped') {
      setText(String(check.value));
      onChange(check.value);
      setNotice(clampNotice(check.value));
      setNoticeTick((n) => n + 1);
    }
  };

  const rules = { min, max, integer };
  const stepBase = getStepBase(focused ? text : null, Number(shown), rules);
  const step = (delta: number) => {
    const next = stepNumber(stepBase, delta * stepSize, rules);
    setText(String(next));
    setBadInput(null);
    setNotice(null);
    if (next !== value) onChange(next);
  };

  // Value at the moment of focus, restored by Escape (typing commits live)
  const focusValue = useRef(value);
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const delta = getKeyStep(e);
    if (delta !== null) {
      // Stops the native step of the number input
      e.preventDefault();
      step(delta);
      return;
    }
    if (e.key !== 'Escape') return;
    const initial = focusValue.current;
    // Claimed only when there is something to revert, so a dialog around the field can close on Escape otherwise
    if (value !== initial || text !== shown || badInput !== null) e.preventDefault();
    if (value !== initial) onChange(initial);
    setText(show(initial));
    setBadInput(null);
    setNotice(null);
    leaveField(e.currentTarget);
  };

  // While not focused the field always mirrors the external value (it may change from elsewhere, e.g. dragging)
  const check = focused ? validateNumberInput(text, { min, max, integer }) : null;
  const reason = badInput ?? (check?.kind === 'error' ? check.message : null);
  // A text equal to the committed value is never flagged (a loaded value can be outside the typing rules)
  const error = reason !== null && text !== shown ? reason : null;
  const message = error ?? notice;
  const beside = error !== null && fitsBesideStepper(error);

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {!compact && !labelHidden && (
        // The wrapper keeps the label a line of its own, with or without a tooltip
        <div className="flex">
          <Tooltip content={hint ?? ''} passThrough>
            <label htmlFor={id} className={labelClass}>
              {label}
            </label>
          </Tooltip>
        </div>
      )}
      <div className="group/number relative">
        <input
          ref={inputRef}
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min ?? undefined}
          max={max ?? undefined}
          step={integer ? 1 : 'any'}
          value={focused ? text : shown}
          disabled={disabled}
          onChange={(e) => handleChange(e.target)}
          onFocus={(e) => {
            setText(shown);
            setBadInput(null);
            setFocused(true);
            focusValue.current = value;
            // Select the current value so it can be replaced right away
            e.currentTarget.select();
            onFocus?.();
          }}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          onKeyDown={onKeyDown}
          // Scrolling the page must not change the value under the pointer
          onWheel={(e) => {
            if (document.activeElement === e.currentTarget) leaveField(e.currentTarget);
          }}
          aria-invalid={error !== null}
          aria-describedby={message ? messageId : undefined}
          aria-label={compact || labelHidden ? label : undefined}
          aria-description={hint}
          className={`${fieldClass} ${noSpinnerClass} ${compact ? 'h-control-sm px-1.5 text-caption' : 'h-control'} ${
            error ? 'border-danger! focus:border-danger!' : notice ? 'border-warning! focus:border-warning!' : ''
          } ${suffix && suffix.length > 2 ? 'pr-16' : 'pr-14'}`}
        />
        {!disabled && (
          <NumberStepper
            label={label}
            onStep={step}
            canDecrease={min === null || stepBase !== min}
            canIncrease={max === null || stepBase !== max}
            covered={message !== null && !beside}
            inputRef={inputRef}
          />
        )}
        {message ? (
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-1 flex items-center rounded-chip bg-field px-1.5 text-caption font-medium tabular ${
              beside ? 'right-13' : 'right-1'
            } ${error ? 'text-danger' : 'text-warning'}`}
          >
            {message}
          </span>
        ) : (
          suffix && (
            <span
              className={`pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-fg-subtle ${
                disabled ? '' : 'group-focus-within/number:invisible group-hover/number:invisible'
              }`}
            >
              {suffix}
            </span>
          )
        )}
        {/* Always mounted so screen readers pick the message up when it appears */}
        <span id={messageId} role="status" className="sr-only">
          {message ? `${label}: ${message}` : ''}
        </span>
      </div>
    </div>
  );
}
