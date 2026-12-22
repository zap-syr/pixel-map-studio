import { useId, useState } from 'react';
import { fieldClass, labelClass } from './ui/styles';

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Smallest accepted value (default: 1); null means no lower bound (e.g. for offsets). */
  min?: number | null;
  /** Accept only whole numbers (default: true). */
  integer?: boolean;
  suffix?: string;
  /** Small label-less variant for overlays (the label is used as aria-label). */
  compact?: boolean;
  /** Full-size field whose visible label is provided by the caller (the label is used as aria-label). */
  labelHidden?: boolean;
}

/**
 * Numeric input that keeps its own text state, so an empty or partially typed
 * value never reaches the app state. Only valid numbers >= min are committed.
 */
export default function NumberField({
  label,
  value,
  onChange,
  min = 1,
  integer = true,
  suffix,
  compact = false,
  labelHidden = false,
}: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);

  const handleChange = (next: string) => {
    setText(next);
    const parsed = Number(next);
    if (next.trim() === '' || !Number.isFinite(parsed) || (min !== null && parsed < min)) return;
    if (integer && !Number.isInteger(parsed)) return;
    onChange(parsed);
  };

  // While not focused the field always mirrors the external value (it may change from elsewhere, e.g. dragging)
  const invalid = focused && text !== String(value);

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
          step={integer ? 1 : 'any'}
          value={focused ? text : String(value)}
          onChange={(e) => handleChange(e.target.value)}
          onFocus={(e) => {
            setText(String(value));
            setFocused(true);
            // Select the current value so it can be replaced right away
            e.currentTarget.select();
          }}
          onBlur={() => setFocused(false)}
          aria-invalid={invalid}
          aria-label={compact || labelHidden ? label : undefined}
          className={`${fieldClass} ${compact ? 'h-control-sm px-1.5 text-caption' : 'h-control'} ${
            invalid ? 'border-warning!' : ''
          } ${suffix ? (suffix.length > 2 ? 'pr-16' : 'pr-9') : ''}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-caption text-fg-subtle">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
