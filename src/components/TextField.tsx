import { useId } from 'react';
import { fieldClass, labelClass } from './ui/styles';

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /**
   * Validation message of the caller. Passing the prop (even as an empty string) reserves one line under the
   * field for it, so showing or hiding the message never moves the layout; leave it out for no line at all.
   */
  error?: string;
  disabled?: boolean;
  maxLength?: number;
}

export default function TextField({ label, value, onChange, placeholder, error, disabled, maxLength }: TextFieldProps) {
  const id = useId();
  const errorId = useId();
  const invalid = error !== undefined && error !== '';

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        // Select the current value so it can be replaced right away
        onFocus={(e) => e.currentTarget.select()}
        aria-invalid={invalid}
        aria-describedby={error !== undefined ? errorId : undefined}
        className={`h-control ${fieldClass} ${invalid ? 'border-danger! focus:border-danger!' : ''}`}
      />
      {error !== undefined && (
        // role="status" stays mounted so a message appearing later is announced
        <p id={errorId} role="status" className="-mt-0.5 min-h-4 text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
