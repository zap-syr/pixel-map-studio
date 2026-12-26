import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { plainCodec, type NumberCodec } from '../lib/fieldCodecs';
import { fitsBesideStepper, getDueWrite, getKeyStep } from '../lib/numberInput';
import { leaveField } from '../lib/domFocus';
import { forgetTyping, markRevert, startFieldPart } from '../store/historyStamp';
import NumberStepper from './ui/NumberStepper';
import Tooltip from './ui/Tooltip';
import { numberInputProps } from './ui/numberInputProps';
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
  /** Decimals shown for a value that is not typed in (a calculated one); the value itself is not rounded. */
  digits?: number;
  /** What one press of a stepper button or arrow key adds (default: 1). */
  step?: number;
  /**
   * For a number that is not written as it is stored (lengths, weights): it then says how the value reads, steps
   * and is typed, in place of `digits`, `step` and `suffix`.
   */
  codec?: NumberCodec;
  disabled?: boolean;
  /** Shows a dash instead of the number, for a disabled field whose value means nothing at the moment. */
  blank?: boolean;
  /** Tooltip of the label. */
  hint?: string;
  /** Start and end of one edit (focus to blur). */
  onFocus?: () => void;
  onBlur?: () => void;
  /**
   * For a field whose change touches more than the number it shows: Escape, and typing the old number again, then
   * call this instead of writing the old number back.
   */
  onRevert?: () => void;
  /** Typing the number the field already reads is a change too, where writing it does more than keep the number. */
  retypeWrites?: boolean;
  /**
   * Makes the field one that may stay empty; `value` means nothing while `empty`. A `required` one says so as long
   * as it is empty.
   */
  optional?: { empty: boolean; onClear: () => void; placeholder: string; warn?: boolean; required?: boolean };
}

/** How long the "max N" notice replaces the unit after a value was clamped. */
const NOTICE_MS = 2000;

/**
 * Numeric input that keeps its own text state, so an empty or partially typed value never reaches the app
 * state. Only valid numbers within the bounds are committed; a number above `max` is clamped and the field says
 * so for a moment (a codec may leave the text as typed until then). An invalid entry (empty, below `min`, decimals in
 * a whole-number field) turns the border red with a short reason, and leaving it brings back the value from before the
 * edit, not one that was committed on the way to it. Messages take the place of the unit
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
  codec: given,
  disabled = false,
  blank = false,
  hint,
  onFocus,
  onBlur,
  onRevert,
  retypeWrites = false,
  optional,
}: NumberFieldProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const messageId = useId();
  const codec = given ?? plainCodec(digits, stepSize);
  const unit = given ? given.suffix : suffix;
  const show = codec.format;
  const empty = optional?.empty ?? false;
  const shown = empty ? '' : show(value);
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);
  // A new object restarts the timer, also for the same words
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  // The text of the clamped value while what was typed still stands (getDueWrite)
  const pendingWrite = useRef<string | null>(null);
  const shownNow = useRef(shown);
  useLayoutEffect(() => {
    shownNow.current = shown;
  });
  const selectWritten = useRef(false);
  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => {
      setNotice(null);
      // No key for as long as the notice stands: the typing is over, and the field must not go on showing a number
      // it does not hold
      const input = inputRef.current;
      if (!input || input !== document.activeElement) return;
      const write = getDueWrite(pendingWrite.current, shownNow.current, input.value);
      if (write === null) return;
      selectWritten.current = true;
      setText(write);
      forgetTyping();
    }, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);
  // Selected as on focus: a unit mark typed now replaces the number instead of turning it into another one
  useLayoutEffect(() => {
    if (!selectWritten.current) return;
    selectWritten.current = false;
    inputRef.current?.select();
  }, [text]);

  // Whether this edit (focus to blur) has written anything
  const dirty = useRef(false);
  // Value at the moment of focus (typing commits live), restored by Escape and after a text that is refused;
  // null for an empty field
  const current = empty ? null : value;
  const focusValue = useRef(current);
  const restore = () => {
    if (onRevert) {
      if (dirty.current) onRevert();
    } else if (current !== focusValue.current) {
      if (focusValue.current === null) optional?.onClear();
      else onChange(focusValue.current);
    }
  };
  const commit = (next: number) => {
    const before = focusValue.current;
    // What reads as before is no change: the exact value stays, not its rounded form, and so does whatever else
    // `onRevert` puts back
    const keeps = !retypeWrites && (codec.keepsOriginal || onRevert !== undefined);
    if (focused && keeps && before !== null && codec.same(next, before)) {
      // Nothing of this edit stays to undo
      markRevert();
      restore();
      dirty.current = false;
      return;
    }
    dirty.current = true;
    onChange(next);
  };

  const rules = { min, max, integer };
  const handleChange = (next: string) => {
    setText(next);
    if (optional && next.trim() === '') {
      setNotice(null);
      // Empty as it was at focus is no change: what the typing took with it comes back, instead of being cleared
      if (focusValue.current === null && onRevert) revert();
      else {
        dirty.current = true;
        optional.onClear();
      }
      return;
    }
    const check = codec.check(next, rules);
    // Typing on makes an old clamp notice obsolete
    if (check.kind !== 'clamped') setNotice(null);
    if (check.kind === 'ok') {
      commit(check.value);
    } else if (check.kind === 'clamped') {
      const replaced = codec.clampedText(check.value);
      if (replaced !== null) {
        setText(replaced);
        // Ctrl+Z would otherwise stay with a field that has nothing left to take back
        forgetTyping();
      }
      commit(check.value);
      pendingWrite.current = replaced === null ? show(check.value) : null;
      setNotice({ text: codec.notice(check.value) });
    }
  };

  const typed = focused ? codec.check(text, rules) : null;
  const stepBase = typed?.kind === 'ok' ? typed.value : empty ? 0 : codec.base(value);
  const step = (delta: number) => {
    const next = codec.step(stepBase, delta, rules);
    setText(show(next));
    setNotice(null);
    if (next !== value || empty) commit(next);
  };
  const atBound = (bound: number | null) => bound !== null && codec.same(stepBase, bound);

  const revert = () => {
    // Part of the same edit for the history: nothing stays to undo
    markRevert();
    restore();
    dirty.current = false;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Any key, Shift for a mark too, says the typing goes on
    if (notice !== null && pendingWrite.current !== null) setNotice({ ...notice });
    const delta = getKeyStep(e);
    if (delta !== null) {
      // The caret must not jump to an end of the text
      e.preventDefault();
      // A held key is one step of the history
      if (!e.repeat) startFieldPart();
      step(delta);
      return;
    }
    // An unusable entry stays on screen with its reason, so it can be corrected (see lib/fieldKeys.ts)
    if (e.key === 'Enter' && error !== null) e.preventDefault();
    if (e.key !== 'Escape') return;
    const initial = focusValue.current;
    // Claimed only when there is something to revert, so a dialog around the field can close on Escape otherwise
    const changed = onRevert ? dirty.current : current !== initial;
    if (changed || text !== shown) e.preventDefault();
    revert();
    setText(initial === null ? '' : show(initial));
    setNotice(null);
    leaveField(e.currentTarget);
  };

  // While not focused the field always mirrors the external value (it may change from elsewhere, e.g. dragging)
  const reason = typed?.kind === 'error' ? typed.message : null;
  // A text equal to the committed value is never flagged (a loaded value can be outside the typing rules)
  const missing = optional?.required && empty && (focused ? text : shown) === '' ? 'Required' : null;
  const refused = reason !== null && text !== shown;
  const error = refused ? reason : missing;
  const message = error ?? notice?.text ?? null;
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
          {...numberInputProps(codec.shown(value), {
            min: min === null ? null : codec.shown(min),
            max: max === null ? null : codec.shown(max),
            integer,
          })}
          value={blank ? '-' : focused ? text : shown}
          // A length in feet and inches is not the number it stands for
          aria-valuetext={!blank && !empty && Number.isNaN(Number(shown)) ? shown : undefined}
          // The number behind the dash means nothing, so it is not announced either
          {...((blank || empty) && { 'aria-valuenow': undefined })}
          placeholder={optional?.placeholder}
          disabled={disabled}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={(e) => {
            setText(shown);
            pendingWrite.current = null;
            dirty.current = false;
            setFocused(true);
            focusValue.current = current;
            // Select the current value so it can be replaced right away
            e.currentTarget.select();
            onFocus?.();
          }}
          onBlur={() => {
            // "1,000" or "800 c" must not leave behind what was committed on the way to it
            if (dirty.current && refused) revert();
            pendingWrite.current = null;
            setFocused(false);
            onBlur?.();
          }}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => getKeyStep(e) !== null && startFieldPart()}
          // Scrolling the page must not change the value under the pointer
          onWheel={(e) => {
            if (document.activeElement === e.currentTarget) leaveField(e.currentTarget);
          }}
          aria-invalid={error !== null}
          aria-describedby={message ? messageId : undefined}
          aria-label={compact || labelHidden ? label : undefined}
          aria-description={hint}
          className={`${fieldClass} ${compact ? 'h-control-sm px-1.5 text-caption' : 'h-control'} ${
            error
              ? 'border-danger! focus:border-danger!'
              : notice || optional?.warn
                ? 'border-warning! focus:border-warning!'
                : ''
          } ${
            // An optional field leaves room for its placeholder: it has no stepper buttons while empty
            optional
              ? `placeholder:text-caption pr-8 ${empty ? '' : 'group-focus-within/number:pr-14 group-hover/number:pr-14'}`
              : unit && unit.length > 2
                ? 'pr-16'
                : 'pr-14'
          }`}
        />
        {!disabled && !empty && (
          <NumberStepper
            label={label}
            onStep={step}
            canDecrease={!atBound(min)}
            canIncrease={!atBound(max)}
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
          unit && (
            <span
              className={`pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-fg-subtle ${
                // The unit makes way for the stepper buttons, where there are any
                disabled || empty ? '' : 'group-focus-within/number:invisible group-hover/number:invisible'
              }`}
            >
              {unit}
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
