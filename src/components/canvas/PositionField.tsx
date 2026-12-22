import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { fieldClass, labelClass } from '../ui/styles';

interface PositionFieldProps {
  label: string;
  /** Current position in px (never negative). */
  value: number;
  disabled?: boolean;
  /** Called with a whole number >= 0 that differs from `value`. */
  onCommit: (value: number) => void;
  /** Called when a negative number was typed (it is clamped to 0). */
  onClamped: () => void;
}

/**
 * Whole-number px field that commits once, on Enter or blur (typing "50" must not apply 5 and then 50).
 * Escape reverts the text, invalid input is discarded, negative input is clamped to 0.
 */
export default function PositionField({ label, value, disabled = false, onCommit, onClamped }: PositionFieldProps) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  // Set by Escape so the blur it causes does not commit
  const reverting = useRef(false);

  const commit = () => {
    const parsed = Number(text);
    if (text.trim() === '' || !Number.isInteger(parsed)) {
      setText(String(value));
      return;
    }
    if (parsed < 0) onClamped();
    const next = Math.max(0, parsed);
    setText(String(next));
    if (next !== value) onCommit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
      e.currentTarget.select();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      reverting.current = true;
      setText(String(value));
      e.currentTarget.blur();
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          disabled={disabled}
          value={focused ? text : String(value)}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => {
            setText(String(value));
            setFocused(true);
            e.currentTarget.select();
          }}
          onBlur={() => {
            if (reverting.current) reverting.current = false;
            else commit();
            setFocused(false);
          }}
          onKeyDown={onKeyDown}
          className={`${fieldClass} h-control pr-9`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-fg-subtle">
          px
        </span>
      </div>
    </div>
  );
}
