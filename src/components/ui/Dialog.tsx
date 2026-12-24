import { useEffect, useId, useLayoutEffect, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { trapTabKey } from '../../lib/domFocus';
import { isStrayKey, judgeMouse, NO_PRESS } from '../../lib/strayInput';

interface DialogProps {
  title: string;
  /** The text under the title. */
  description: ReactNode;
  /** Esc. */
  onCancel: () => void;
  /** Enter while no button or field has the focus: the main action. */
  onEnter?: () => void;
  /** Focused when the dialog opens; without it the dialog itself. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * A small modal question: a title, a body and buttons. Keeps Tab inside and lets Esc cancel. A dialog that has
 * just opened takes nothing that belongs to the action before it (see lib/strayInput.ts): give a dialog that
 * replaces another one its own `key`, so that it opens anew.
 */
export default function Dialog({ title, description, onCancel, onEnter, initialFocusRef, children }: DialogProps) {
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
  }, []);

  useEffect(() => {
    (initialFocusRef?.current ?? dialogRef.current)?.focus();
    // Before anything else sees the key, and before it presses the focused button
    const onStray = (e: KeyboardEvent) => {
      if (isStrayKey({ sinceOpenMs: performance.now() - openedAt.current, key: e.key, repeat: e.repeat })) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      const { onCancel, onEnter } = handlers.current;
      if (e.key === 'Escape') onCancel();
      else if (e.key === 'Enter' && onEnter) {
        // A focused button or field keeps its own Enter
        if (e.target instanceof Element && e.target.closest('button, a[href], input, textarea, select')) return;
        e.preventDefault();
        onEnter();
      } else if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onStray, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onStray, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [initialFocusRef]);

  /** Also the press: it would move the focus, and so Enter, onto the button under the pointer. */
  const blockStray = (e: MouseEvent) => {
    const sinceOpenMs = performance.now() - openedAt.current;
    const judged = judgeMouse(presses.current, { down: e.type === 'mousedown', sinceOpenMs, clicks: e.detail });
    presses.current = judged.memory;
    if (judged.stray) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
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
        <div>
          <h2 id={titleId} className="text-title font-semibold text-fg">
            {title}
          </h2>
          <p className="mt-1 break-words text-body text-fg-muted">{description}</p>
        </div>
        {children}
      </div>
    </div>
  );
}
