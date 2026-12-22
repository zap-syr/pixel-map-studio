import type { ReactNode } from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label; the whole row is the hit target. Without it pass aria-label. */
  children?: ReactNode;
  'aria-label'?: string;
  disabled?: boolean;
  className?: string;
}

/** On/off switch (role="switch"): 36 x 20 pill, off state has a 3:1 border so it stays visible on the panel. */
export default function Switch({ checked, onChange, children, disabled = false, className = '', ...aria }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={aria['aria-label']}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`group inline-flex min-h-6 cursor-pointer items-center gap-2 text-left text-body disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <span
        aria-hidden
        className={`relative h-5 w-9 shrink-0 rounded-full border transition-colors duration-(--dur-2) group-hover:border-control-hover ${
          checked ? 'border-primary bg-primary' : 'border-control bg-field'
        }`}
      >
        <span
          className={`absolute top-px left-px size-4 rounded-full transition-[translate,background-color] duration-(--dur-2) ease-(--ease-out) ${
            checked ? 'translate-x-4 bg-white' : 'translate-x-0 bg-fg-muted'
          }`}
        />
      </span>
      {children !== undefined && <span className={checked ? 'text-fg' : 'text-fg-muted'}>{children}</span>}
    </button>
  );
}
