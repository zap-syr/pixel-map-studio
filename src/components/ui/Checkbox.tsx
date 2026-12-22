import { useEffect, useRef, type ReactNode } from 'react';
import { Check, Minus } from 'lucide-react';

interface CheckboxProps {
  checked: boolean;
  /** Mixed state (some of a group are checked); a click makes it checked. */
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label; without it pass aria-label. */
  children?: ReactNode;
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Checkbox on top of a real (visually hidden) input, so keyboard, forms and screen readers work natively.
 * The 16 px box has a 3:1 border; the label gives a hit area of at least 24 px.
 */
export default function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  children,
  disabled = false,
  className = '',
  ...aria
}: CheckboxProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) inputRef.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const filled = checked || indeterminate;

  return (
    <label
      // w-fit: in a column flex container the label must not stretch (empty space would toggle it);
      // a textless box still gets a 24 x 24 hit area
      className={`group relative inline-flex min-h-6 w-fit max-w-full items-center gap-2 text-body ${
        children === undefined ? 'min-w-6 justify-center' : 'min-w-0'
      } ${disabled ? 'cursor-not-allowed text-fg-disabled' : 'cursor-pointer text-fg'} ${className}`}
    >
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={aria['aria-label']}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={`flex size-4 shrink-0 items-center justify-center rounded-chip border-[1.5px] text-primary-fg transition-colors duration-(--dur-1) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
          filled ? 'border-primary bg-primary' : 'border-control bg-transparent group-hover:border-control-hover'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        {indeterminate ? <Minus size={12} strokeWidth={3} /> : checked ? <Check size={12} strokeWidth={3} /> : null}
      </span>
      {children !== undefined && <span className="min-w-0 truncate">{children}</span>}
    </label>
  );
}
