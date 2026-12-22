import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import Tooltip from './Tooltip';
import type { Side } from './placement';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label' | 'children'> {
  /** Required: the accessible name and the tooltip text. */
  label: string;
  /** The 16 px icon (a lucide element). */
  icon: ReactNode;
  shortcut?: string;
  tooltipSide?: Side;
  /** Destructive hover (red). */
  danger?: boolean;
  /** Toggle state; adds aria-pressed and a selected look. */
  pressed?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** Square icon button (28 px, 24 px compact) that always carries a tooltip and an aria-label. */
export default function IconButton({
  label,
  icon,
  shortcut,
  tooltipSide,
  danger = false,
  pressed,
  className = '',
  ...rest
}: IconButtonProps) {
  return (
    // Icon buttons sit in rows and toolbars: their label must not catch clicks meant for a neighbor
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide} passThrough>
      <button
        {...rest}
        type="button"
        aria-label={label}
        aria-pressed={pressed}
        className={`inline-flex size-icon-btn shrink-0 cursor-pointer items-center justify-center rounded-control-sm transition-colors duration-(--dur-1) disabled:cursor-not-allowed disabled:text-fg-disabled disabled:hover:bg-transparent ${
          danger ? 'text-fg-muted hover:bg-danger/15 hover:text-danger' : 'text-fg-muted hover:bg-hover hover:text-fg'
        } ${pressed ? 'bg-selected text-fg' : ''} ${className}`}
      >
        {icon}
      </button>
    </Tooltip>
  );
}
