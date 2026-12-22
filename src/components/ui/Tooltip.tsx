import { cloneElement, useCallback, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import FloatingLayer from './FloatingLayer';
import type { Side } from './placement';
import { formatShortcut, isMacPlatform } from './textHelpers';

const SHOW_DELAY_MS = 500;
/** A tooltip that opens within this time after another one closed shows without delay. */
const GROUP_WINDOW_MS = 300;
/** Grace period that lets the pointer travel from the trigger onto the tooltip. */
const LEAVE_GRACE_MS = 120;

let lastClosedAt = 0;

interface TooltipProps {
  content: string;
  /** Shortcut hint shown as a key chip, for example "F2" or "Ctrl+D". */
  shortcut?: string;
  side?: Side;
  /** The trigger: one focusable element (it receives aria-describedby while the tooltip is open). */
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/**
 * Custom tooltip: opens after a short delay on hover, immediately on keyboard focus, closes on Escape, blur,
 * press or scroll, and stays open while the pointer is over it (WCAG 1.4.13). Placement flips like the Select.
 * The trigger is wrapped in an inline-flex span that carries the listeners and serves as the anchor.
 */
export default function Tooltip({ content, shortcut, side = 'top', children }: TooltipProps) {
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const showTimer = useRef<number | undefined>(undefined);
  const leaveTimer = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);

  const clearTimers = useCallback(() => {
    window.clearTimeout(showTimer.current);
    window.clearTimeout(leaveTimer.current);
  }, []);

  const hide = useCallback(() => {
    clearTimers();
    setOpen((was) => {
      if (was) lastClosedAt = Date.now();
      return false;
    });
  }, [clearTimers]);

  const show = useCallback(
    (immediate: boolean) => {
      clearTimers();
      const delay = immediate || Date.now() - lastClosedAt < GROUP_WINDOW_MS ? 0 : SHOW_DELAY_MS;
      if (delay === 0) setOpen(true);
      else showTimer.current = window.setTimeout(() => setOpen(true), delay);
    },
    [clearTimers],
  );

  useEffect(() => clearTimers, [clearTimers]);

  // Scrolling anywhere hides the tooltip
  useEffect(() => {
    if (!open) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [open, hide]);

  if (!content) return children;

  const trigger = open ? cloneElement(children, { 'aria-describedby': id }) : children;

  return (
    <>
      <span
        ref={anchorRef}
        className="inline-flex"
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') show(false);
        }}
        onPointerLeave={() => {
          clearTimers();
          leaveTimer.current = window.setTimeout(hide, LEAVE_GRACE_MS);
        }}
        onPointerDown={hide}
        onFocus={(e) => {
          // Only keyboard focus shows it; a mouse click focuses the button without a tooltip
          if (e.target instanceof HTMLElement && e.target.matches(':focus-visible')) show(true);
        }}
        onBlur={hide}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            hide();
          }
        }}
      >
        {trigger}
      </span>
      {open && (
        <FloatingLayer
          anchorRef={anchorRef}
          side={side}
          align="center"
          offset={6}
          maxWidth={240}
          id={id}
          role="tooltip"
          onPointerEnter={() => window.clearTimeout(leaveTimer.current)}
          onPointerLeave={hide}
          className="rounded-control-sm border border-popover bg-raised px-2 py-1.5 text-caption text-fg shadow-popover"
        >
          <span className="flex items-center gap-2">
            <span>{content}</span>
            {shortcut && (
              <kbd className="rounded-chip bg-panel px-1.5 py-px font-sans text-caption text-fg-muted">
                {formatShortcut(shortcut, isMacPlatform())}
              </kbd>
            )}
          </span>
        </FloatingLayer>
      )}
    </>
  );
}
