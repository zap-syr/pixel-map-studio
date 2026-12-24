import { useEffect, useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { createDialogStack } from '../../lib/dialogStack';
import { trapTabKey } from '../../lib/domFocus';
import { isStrayKey, judgeMouse, NO_PRESS } from '../../lib/strayInput';

interface DialogProps {
  title: string;
  /** The text under the title. */
  description: ReactNode;
  /** A picture to the left of the title and the text. */
  image?: ReactNode;
  /** Esc. */
  onCancel: () => void;
  /** Enter while no button or field has the focus: the main action. */
  onEnter?: () => void;
  /** Focused when the dialog opens; without it the dialog itself. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /**
   * For a question that can come over anything: it lies above every other dialog, popover and menu, leaves them
   * as they are and hands the focus back when it closes.
   */
  onTop?: boolean;
  children: ReactNode;
}

const openDialogs = createDialogStack();

/**
 * A small modal question: a title, a body and buttons. Keeps Tab inside and lets Esc cancel; of several open
 * dialogs only the front one hears the keys. A dialog that has just opened takes nothing that belongs to the
 * action before it (see lib/strayInput.ts): give a dialog that replaces another one its own `key`, so that it
 * opens anew.
 */
export default function Dialog({
  title,
  description,
  image,
  onCancel,
  onEnter,
  initialFocusRef,
  onTop = false,
  children,
}: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const openedAt = useRef(0);
  const presses = useRef(NO_PRESS);
  const handlers = useRef({ onCancel, onEnter });
  useEffect(() => {
    handlers.current = { onCancel, onEnter };
  });

  useLayoutEffect(() => {
    openedAt.current = performance.now();
    return openDialogs.add(dialogRef, onTop);
  }, [onTop]);

  useEffect(() => {
    const opener = document.activeElement;
    (initialFocusRef?.current ?? dialogRef.current)?.focus();
    // Before anything else sees the key, and before it presses the focused button
    const onKey = (e: KeyboardEvent) => {
      if (!openDialogs.isFront(dialogRef)) return;
      // The time of the press, not of now: one made while the page was busy may arrive long after
      if (isStrayKey({ sinceOpenMs: e.timeStamp - openedAt.current, key: e.key, repeat: e.repeat })) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.key !== 'Escape' && e.key !== 'Enter' && e.key !== 'Tab') return;
      // What lies under the dialog must not act on these
      e.stopPropagation();
      const { onCancel, onEnter } = handlers.current;
      if (e.key === 'Escape') {
        // One press closes one dialog
        if (e.defaultPrevented) return;
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter') {
        // A focused button or field keeps its own Enter
        if (e.target instanceof Element && e.target.closest('button, a[href], input, textarea, select')) return;
        if (!onEnter) return;
        e.preventDefault();
        onEnter();
      } else if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    // A press on a dialog on top is no press "outside" for the menu or popover below it
    const keep = (e: Event) => e.stopPropagation();
    window.addEventListener('keydown', onKey, true);
    if (onTop) window.addEventListener('pointerdown', keep, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('pointerdown', keep, true);
      if (onTop && opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [initialFocusRef, onTop]);

  /** Also the press: it would move the focus, and so Enter, onto the button under the pointer. */
  const blockStray = (e: MouseEvent) => {
    const sinceOpenMs = e.timeStamp - openedAt.current;
    const judged = judgeMouse(presses.current, { down: e.type === 'mousedown', sinceOpenMs, clicks: e.detail });
    presses.current = judged.memory;
    if (judged.stray) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div
      // 80 is above the menus and popovers (70)
      className={`fixed inset-0 ${onTop ? 'z-80' : 'z-50'} flex items-center justify-center bg-black/60 p-4`}
      onMouseDownCapture={blockStray}
      onClickCapture={blockStray}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="app-no-drag flex w-full max-w-md flex-col gap-4 rounded-panel border border-popover bg-panel p-5 shadow-popover outline-none"
      >
        <div className={image ? 'flex items-start gap-4' : undefined}>
          {image}
          <div>
            <h2 id={titleId} className="text-title font-semibold text-fg">
              {title}
            </h2>
            <p className="mt-1 break-words text-body text-fg-muted">{description}</p>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
