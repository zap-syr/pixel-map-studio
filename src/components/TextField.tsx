import { useId } from 'react';
import { fieldClass, labelClass } from './ui/styles';

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export default function TextField({ label, value, onChange, placeholder }: TextFieldProps) {
  const id = useId();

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
        onChange={(e) => onChange(e.target.value)}
        // Select the current value so it can be replaced right away
        onFocus={(e) => e.currentTarget.select()}
        className={`h-control ${fieldClass}`}
      />
    </div>
  );
}
