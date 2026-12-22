import { useEffect, useId, useState } from 'react';
import { clampNotice, describeBadInput, validateNumberInput } from '../lib/numberInput';
import { fieldClass, labelClass } from './ui/styles';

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
}

/** How long the "max N" notice replaces the unit after a value was clamped. */
const NOTICE_MS = 2000;

/**
 * Numeric input that keeps its own text state, so an empty or partially typed value never reaches the app
 * state. Only valid numbers within the bounds are committed; a number above `max` is clamped and the field says
 * so for a moment. An invalid entry (empty, below `min`, decimals in a whole-number field) turns the border red
 * with a short reason, and the text goes back to the current value on blur. Messages take the place of the unit
 * inside the field, so nothing around the field moves.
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
}: NumberFieldProps) {
  const id = useId();
  const messageId = useId();
  const [text, setText] = useState(String(value));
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

  // While not focused the field always mirrors the external value (it may change from elsewhere, e.g. dragging)
  const check = focused ? validateNumberInput(text, { min, max, integer }) : null;
  const reason = badInput ?? (check?.kind === 'error' ? check.message : null);
  // A text equal to the committed value is never flagged (a loaded value can be outside the typing rules)
  const error = reason !== null && text !== String(value) ? reason : null;
  const message = error ?? notice;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {!compact && !labelHidden && (
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min ?? undefined}
          max={max ?? undefined}
          step={integer ? 1 : 'any'}
          value={focused ? text : String(value)}
          onChange={(e) => handleChange(e.target)}
          onFocus={(e) => {
            setText(String(value));
            setBadInput(null);
            setFocused(true);
            // Select the current value so it can be replaced right away
            e.currentTarget.select();
          }}
          onBlur={() => setFocused(false)}
          aria-invalid={error !== null}
          aria-describedby={message ? messageId : undefined}
          aria-label={compact || labelHidden ? label : undefined}
          className={`${fieldClass} ${compact ? 'h-control-sm px-1.5 text-caption' : 'h-control'} ${
            error ? 'border-danger! focus:border-danger!' : notice ? 'border-warning! focus:border-warning!' : ''
          } ${suffix ? (suffix.length > 2 ? 'pr-16' : 'pr-9') : ''}`}
        />
        {message ? (
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-1 right-1 flex items-center rounded-chip bg-field px-1.5 text-caption font-medium tabular ${
              error ? 'text-danger' : 'text-warning'
            }`}
          >
            {message}
          </span>
        ) : (
          suffix && (
            <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-fg-subtle">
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
