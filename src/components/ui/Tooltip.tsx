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

function hasTruncatedText(root: HTMLElement): boolean {
  return Array.from(root.querySelectorAll('*')).some(
    (el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis',
  );
}

interface TooltipProps {
  content: string;
  /** Shortcut hint shown as a key chip, for example "F2" or "Ctrl+D". */
  shortcut?: string;
  side?: Side;
  /** Layout classes for the wrapper span (for example "w-full" or "shrink-0") when the default inline-flex does not fit. */
  className?: string;
  /** Show only while text inside the trigger is cut off with an ellipsis (the content repeats that text). */
  onlyWhenTruncated?: boolean;
  /**
   * The tooltip ignores the pointer and closes as soon as the pointer leaves the trigger: for triggers in lists and
   * tight groups, where it covers controls that must stay clickable. Implied by onlyWhenTruncated.
   */
  passThrough?: boolean;
  /** Wider than the default for a text of several sentences. */
  maxWidth?: number;
  /** Gap to the trigger. */
  offset?: number;
  /** For side `right`: moves the tooltip down from the top of the trigger. */
  shift?: number;
  /** Escape closes the tooltip and goes on: in a menu one press closes the list, not only its tooltip. */
  passEscape?: boolean;
  /** The trigger: one focusable element (it receives aria-describedby while the tooltip is open). */
  children: ReactElement<{ 'aria-describedby'?: string }>;
}

/**
 * Custom tooltip: opens after a short delay on hover, immediately on keyboard focus, closes on Escape, blur,
 * press or scroll, and stays open while the pointer is over it (WCAG 1.4.13). Placement flips like the Select.
 * The trigger is wrapped in an inline-flex span that carries the listeners and serves as the anchor.
 */
export default function Tooltip({
  content,
  shortcut,
  side = 'top',
  className = '',
  onlyWhenTruncated = false,
  passThrough = false,
  maxWidth = 240,
  offset = 6,
  shift,
  passEscape = false,
  children,
}: TooltipProps) {
  const ignoresPointer = passThrough || onlyWhenTruncated;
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
      // Measured when it opens: the width of the trigger may have changed since the last time
      const openNow = () => {
        const anchor = anchorRef.current;
        if (!onlyWhenTruncated || (anchor && hasTruncatedText(anchor))) setOpen(true);
      };
      if (delay === 0) openNow();
      else showTimer.current = window.setTimeout(openNow, delay);
    },
    [clearTimers, onlyWhenTruncated],
  );

  const visible = open && content !== '';

  useEffect(() => clearTimers, [clearTimers]);

  // Scrolling anywhere hides the tooltip
  useEffect(() => {
    if (!open) return;
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [open, hide]);

  // Escape closes an open tooltip wherever the focus is (hover-opened ones included). Registered only while
  // visible, in the capture phase, so the key is consumed only when a tooltip was actually showing.
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (!passEscape) e.stopPropagation();
      hide();
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [visible, hide, passEscape]);

  const trigger = visible ? cloneElement(children, { 'aria-describedby': id }) : children;

  // The wrapper is always rendered (also while the content is empty) so the trigger is never remounted
  return (
    <>
      <span
        ref={anchorRef}
        className={`inline-flex ${className}`}
        onPointerEnter={(e) => {
          if (content && e.pointerType !== 'touch') show(false);
        }}
        onPointerLeave={() => {
          clearTimers();
          if (ignoresPointer) hide();
          else leaveTimer.current = window.setTimeout(hide, LEAVE_GRACE_MS);
        }}
        onPointerDown={hide}
        onFocus={(e) => {
          // Only keyboard focus shows it; a mouse click focuses the button without a tooltip
          if (content && e.target instanceof HTMLElement && e.target.matches(':focus-visible')) show(true);
        }}
        onBlur={hide}
      >
        {trigger}
      </span>
      {visible && (
        <FloatingLayer
          anchorRef={anchorRef}
          side={side}
          align="center"
          offset={offset}
          shift={shift}
          maxWidth={maxWidth}
          id={id}
          role="tooltip"
          onPointerEnter={() => window.clearTimeout(leaveTimer.current)}
          onPointerLeave={hide}
          className={`rounded-control-sm border border-popover bg-raised px-2 py-1.5 text-caption text-fg shadow-popover ${
            ignoresPointer ? 'pointer-events-none' : ''
          }`}
        >
          <span className="flex items-center gap-2">
            <span className="min-w-0 [overflow-wrap:anywhere]">{content}</span>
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
