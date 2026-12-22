import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Leading icon, 16 px (pass a lucide element). */
  icon?: ReactNode;
  /** Shows a spinner in place of the icon; the label and the width stay the same. */
  loading?: boolean;
  type?: 'button' | 'submit';
  ref?: Ref<HTMLButtonElement>;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-primary-fg hover:bg-primary-hover active:bg-primary-active',
  secondary:
    'border border-popover bg-raised text-fg hover:bg-[color-mix(in_srgb,var(--bg-raised),white_6%)] active:bg-[color-mix(in_srgb,var(--bg-raised),white_10%)]',
  ghost: 'text-fg-muted hover:bg-hover hover:text-fg active:bg-hover',
  danger: 'bg-(--danger-solid) text-primary-fg hover:brightness-110 active:brightness-95',
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  sm: 'h-control-sm rounded-control-sm px-2.5 text-caption',
  md: 'h-control rounded-control px-3 text-body',
  lg: 'h-control-lg rounded-control px-4 text-title',
};

const DISABLED_CLASS = 'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-raised disabled:text-fg-disabled disabled:hover:bg-raised disabled:hover:brightness-100';

/** Button with four variants and three sizes (all heights follow the density tokens). */
export default function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  loading = false,
  type = 'button',
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 font-medium whitespace-nowrap transition-colors duration-(--dur-1) ${SIZE_CLASS[size]} ${VARIANT_CLASS[variant]} ${DISABLED_CLASS} ${className}`}
    >
      {loading ? <Loader2 size={16} aria-hidden className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
