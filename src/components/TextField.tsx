import { useId } from 'react';

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export default function TextField({ label, value, onChange, placeholder }: TextFieldProps) {
  const id = useId();

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs text-gray-400">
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
        className="w-full rounded-md border border-gray-700 bg-gray-900 px-2 py-1.5 text-sm text-gray-100 outline-none focus:ring-2 focus:ring-sky-500"
      />
    </div>
  );
}
