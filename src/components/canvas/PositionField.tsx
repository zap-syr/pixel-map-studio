import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { MAX_POSITION_PX } from '../../lib/canvasCalc';
import { clampNotice, describeBadInput, getKeyStep, getStepBase, stepNumber, validateNumberInput } from '../../lib/numberInput';
import NumberStepper from '../ui/NumberStepper';
import { fieldClass, labelClass, noSpinnerClass } from '../ui/styles';

interface PositionFieldProps {
  label: string;
  /** Current position in px (never negative). */
  value: number;
  disabled?: boolean;
  /** Called with a whole number from 0 to `MAX_POSITION_PX` that differs from `value`. */
  onCommit: (value: number) => void;
  /** Called when a negative number was typed (it is clamped to 0). */
  onClamped: () => void;
}

/** How long the "max N" notice stays in the field after a commit that was clamped. */
const NOTICE_MS = 2000;

const STEP_RULES = { min: 0, max: MAX_POSITION_PX, integer: true };

type Message = { kind: 'error' | 'notice'; text: string };

/**
 * Whole-number px field. Typed text commits once, on Enter or blur (typing "50" must not apply 5 and then 50);
 * stepper buttons and arrow keys commit at once. While focused it says what will happen to the text: a red reason
 * when it cannot be used (the text goes back on blur, Enter leaves it alone), amber "min 0" / "max N" when it will
 * be clamped. Escape reverts the text.
 */
export default function PositionField({ label, value, disabled = false, onCommit, onClamped }: PositionFieldProps) {
  const id = useId();
  const messageId = useId();
  // Typed text that is not committed yet; null shows the current value (nothing left to commit)
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // The browser rejected the text (the input then reports an empty value): the reason for it
  const [badInput, setBadInput] = useState<string | null>(null);
  // "max N" after a commit that was clamped, shown for a moment even after the field lost the focus
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTick, setNoticeTick] = useState(0);
  // Set by Escape so the blur it causes does not commit
  const reverting = useRef(false);

  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, noticeTick]);

  const text = draft ?? String(value);
  const check = validateNumberInput(text, { min: null, max: MAX_POSITION_PX, integer: true });
  let live: Message | null = null;
  if (badInput) live = { kind: 'error', text: badInput };
  else if (check.kind === 'error') live = { kind: 'error', text: check.message };
  else if (check.kind === 'clamped') live = { kind: 'notice', text: clampNotice(MAX_POSITION_PX) };
  else if (check.value < 0) live = { kind: 'notice', text: 'min 0' };
  // A text equal to the committed value is never flagged
  const message: Message | null = focused && text !== String(value) ? live : notice ? { kind: 'notice', text: notice } : null;
  const isError = message?.kind === 'error';

  /** Applies the typed text. Returns false when it cannot be used (nothing is changed then). */
  const commit = (): boolean => {
    if (draft === null) return true;
    if (badInput || check.kind === 'error') return false;
    const next = Math.max(0, check.value);
    if (check.kind === 'clamped') {
      setNotice(clampNotice(MAX_POSITION_PX));
      setNoticeTick((n) => n + 1);
    } else if (check.value < 0) {
      onClamped();
    }
    setDraft(null);
    if (next !== value) onCommit(next);
    return true;
  };

  const stepBase = getStepBase(draft, value, STEP_RULES);
  const step = (delta: number) => {
    if (disabled) return;
    const next = stepNumber(stepBase, delta, STEP_RULES);
    // The draft is dropped, so the blur does not commit the step a second time
    setDraft(null);
    setBadInput(null);
    setNotice(null);
    if (next !== value) onCommit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const delta = getKeyStep(e);
    if (delta !== null) {
      // Stops the native step of the number input
      e.preventDefault();
      step(delta);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      // An unusable text stays on screen with its reason, so it can be corrected
      if (commit()) e.currentTarget.select();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      reverting.current = true;
      e.currentTarget.blur();
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="group/number relative">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_POSITION_PX}
          step={1}
          disabled={disabled}
          value={text}
          onChange={(e) => {
            setDraft(e.target.value);
            setBadInput(e.target.validity.badInput ? describeBadInput(text) : null);
          }}
          onFocus={(e) => {
            setDraft(null);
            setBadInput(null);
            setFocused(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            if (reverting.current) reverting.current = false;
            else commit();
            setDraft(null);
            setBadInput(null);
            setFocused(false);
          }}
          onKeyDown={onKeyDown}
          aria-invalid={isError}
          aria-describedby={message ? messageId : undefined}
          className={`${fieldClass} ${noSpinnerClass} h-control pr-14 ${
            isError ? 'border-danger! focus:border-danger!' : message ? 'border-warning! focus:border-warning!' : ''
          }`}
        />
        <NumberStepper
          label={label}
          onStep={step}
          canDecrease={!disabled && stepBase !== STEP_RULES.min}
          canIncrease={!disabled && stepBase !== STEP_RULES.max}
          covered={message !== null}
        />
        <span
          aria-hidden
          className={`pointer-events-none absolute flex items-center text-caption tabular ${
            message
              ? `inset-y-1 right-1 rounded-chip bg-field px-1.5 font-medium ${isError ? 'text-danger' : 'text-warning'}`
              : 'inset-y-0 right-2.5 text-fg-subtle group-focus-within/number:invisible group-hover/number:invisible'
          }`}
        >
          {message ? message.text : 'px'}
        </span>
        {/* Always mounted so screen readers pick the message up when it appears */}
        <span id={messageId} role="status" className="sr-only">
          {message ? `${label}: ${message.text}` : ''}
        </span>
      </div>
    </div>
  );
}
