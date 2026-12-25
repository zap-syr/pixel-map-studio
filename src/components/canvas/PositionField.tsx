import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { limitNudge, MAX_POSITION_PX } from '../../lib/canvasCalc';
import {
  clampNotice,
  fitsBesideStepper,
  getKeyStep,
  stepNumber,
  validateNumberInput,
} from '../../lib/numberInput';
import { markRevert, startFieldPart } from '../../store/historyStamp';
import NumberStepper from '../ui/NumberStepper';
import { numberInputProps } from '../ui/numberInputProps';
import { fieldClass, labelClass } from '../ui/styles';

interface PositionFieldProps {
  label: string;
  /** Current position in px (not below `min`). */
  value: number;
  /** Where the selection really is on this axis (canvas coordinate), for Escape to go back to. */
  position: number;
  disabled?: boolean;
  /** Lowest position: 0 on a canvas; an output takes negative ones. */
  min?: number;
  /** Moves to a typed position, a whole number from `min` to `MAX_POSITION_PX` that differs from `value`. */
  onCommit: (value: number) => void;
  /** Moves the selection by `delta` px on this axis. */
  onNudge: (delta: number) => void;
  /** Called when a number below `min` was typed (it is clamped to it). */
  onClamped?: () => void;
}

/** How long the "max N" notice stays in the field after a commit that was clamped. */
const NOTICE_MS = 2000;

type Message = { kind: 'error' | 'notice'; text: string };

/**
 * Whole-number px field. Typed text commits once, on Enter or blur (typing "50" must not apply 5 and then 50) and
 * is an absolute position. Stepper buttons and arrow keys nudge the selection at once. While focused it says what
 * will happen to the text: a red reason when it cannot be used (the text goes back on blur, Enter keeps the field
 * open), amber "min 0" / "max N" when it will be clamped. Escape reverts the text and the steps made since the
 * focus.
 */
export default function PositionField({
  label,
  value,
  position,
  disabled = false,
  min = 0,
  onCommit,
  onNudge,
  onClamped,
}: PositionFieldProps) {
  const stepRules = { min, max: MAX_POSITION_PX, integer: true };
  const id = useId();
  const messageId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Typed text that is not committed yet; null shows the current value (nothing left to commit)
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  // "max N" after a commit that was clamped, shown for a moment even after the field lost the focus
  const [notice, setNotice] = useState<string | null>(null);
  const [noticeTick, setNoticeTick] = useState(0);
  // Set by Escape and the wheel so the blur they cause does not commit
  const reverting = useRef(false);
  // Canvas coordinate that Escape returns to
  const origin = useRef(position);

  useEffect(() => {
    if (notice === null) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, noticeTick]);

  const text = draft ?? String(value);
  const check = validateNumberInput(text, { min: null, max: MAX_POSITION_PX, integer: true });
  let live: Message | null = null;
  if (check.kind === 'error') live = { kind: 'error', text: check.message };
  else if (check.kind === 'clamped') live = { kind: 'notice', text: clampNotice(MAX_POSITION_PX) };
  else if (check.value < min) live = { kind: 'notice', text: `min ${min}` };
  // A text equal to the committed value is never flagged
  const message: Message | null = focused && text !== String(value) ? live : notice ? { kind: 'notice', text: notice } : null;
  const isError = message?.kind === 'error';
  const beside = message?.kind === 'error' && fitsBesideStepper(message.text);

  /**
   * Applies the typed text; an untouched field commits nothing, and neither does a text that cannot be used. A text
   * equal to the shown value is applied too: a shown 0 can be a clamped one, for a selection left of or above the
   * other screens.
   */
  const commit = () => {
    if (draft === null || check.kind === 'error') return;
    const next = Math.max(min, check.value);
    if (check.kind === 'clamped') {
      setNotice(clampNotice(MAX_POSITION_PX));
      setNoticeTick((n) => n + 1);
    } else if (check.value < min) {
      onClamped?.();
    }
    setDraft(null);
    onCommit(next);
  };

  // A valid text that is not committed yet: a step then goes to that position plus or minus the step
  const pending = draft !== null ? validateNumberInput(draft, stepRules) : null;
  const typed = pending?.kind === 'ok' ? pending.value : null;

  const step = (delta: number) => {
    if (disabled) return;
    // The draft is dropped, so the blur does not commit the step a second time
    setDraft(null);
    setNotice(null);
    if (typed !== null) {
      onCommit(stepNumber(typed, delta, stepRules));
    } else {
      const nudge = limitNudge(value, delta);
      if (nudge !== 0) onNudge(nudge);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const delta = getKeyStep(e);
    if (delta !== null) {
      // The caret must not jump to an end of the text
      e.preventDefault();
      // A held key is one step of the history
      if (!e.repeat) startFieldPart();
      step(delta);
    } else if (e.key === 'Enter') {
      // Leaving the field commits (see lib/fieldKeys.ts); an unusable text stays on screen with its reason
      if (draft !== null && check.kind === 'error') e.preventDefault();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      reverting.current = true;
      // Part of the same edit for the history: nothing stays to undo
      markRevert();
      if (origin.current !== position) onNudge(origin.current - position);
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
          ref={inputRef}
          id={id}
          {...numberInputProps(value, stepRules)}
          disabled={disabled}
          value={text}
          // Not onChange: React drops it when the typed text equals the shown one ("0" over a selected "0")
          onInput={(e) => setDraft(e.currentTarget.value)}
          onFocus={(e) => {
            setDraft(null);
            setFocused(true);
            origin.current = position;
            e.currentTarget.select();
          }}
          onBlur={() => {
            if (reverting.current) reverting.current = false;
            else commit();
            setDraft(null);
            setFocused(false);
          }}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => getKeyStep(e) !== null && startFieldPart()}
          // Scrolling the page must not change the value under the pointer; an uncommitted text is dropped
          onWheel={(e) => {
            if (document.activeElement !== e.currentTarget) return;
            reverting.current = true;
            e.currentTarget.blur();
          }}
          aria-invalid={isError}
          aria-describedby={message ? messageId : undefined}
          className={`${fieldClass} h-control pr-14 ${
            isError ? 'border-danger! focus:border-danger!' : message ? 'border-warning! focus:border-warning!' : ''
          }`}
        />
        <NumberStepper
          label={label}
          onStep={step}
          // A nudge back is allowed at 0: the outermost screen moves and the bounds grow
          canDecrease={!disabled && typed !== min}
          canIncrease={!disabled && (typed ?? value) < MAX_POSITION_PX}
          covered={message !== null && !beside}
          inputRef={inputRef}
        />
        <span
          aria-hidden
          className={`pointer-events-none absolute flex items-center text-caption tabular ${
            message
              ? `inset-y-1 ${beside ? 'right-13' : 'right-1'} rounded-chip bg-field px-1.5 font-medium ${isError ? 'text-danger' : 'text-warning'}`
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
