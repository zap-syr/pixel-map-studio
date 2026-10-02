import { useId, useState } from 'react';

interface NumberFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  /** Accept only whole numbers (default: true). */
  integer?: boolean;
  suffix?: string;
}

/**
 * Numeric input that keeps its own text state, so an empty or partially typed
 * value never reaches the app state. Only valid numbers >= min are committed.
 */
export default function NumberField({ label, value, onChange, min = 1, integer = true, suffix }: NumberFieldProps) {
  const id = useId();
  const [text, setText] = useState(String(value));

  const handleChange = (next: string) => {
    setText(next);
    const parsed = Number(next);
    if (next.trim() === '' || !Number.isFinite(parsed) || parsed < min) return;
    if (integer && !Number.isInteger(parsed)) return;
    onChange(parsed);
  };

  const invalid = text !== String(value);

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-gray-400">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode={integer ? 'numeric' : 'decimal'}
          min={min}
          step={integer ? 1 : 'any'}
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          onBlur={() => setText(String(value))}
          aria-invalid={invalid}
          className={`w-full rounded-md border bg-gray-900 px-2 py-1.5 text-sm text-gray-100 outline-none focus:ring-2 focus:ring-sky-500 ${
            invalid ? 'border-amber-500/70' : 'border-gray-700'
          } ${suffix ? 'pr-9' : ''}`}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs text-gray-500">
            {suffix}
          </span>
        )}
      </div>
    </div>
  );
}
