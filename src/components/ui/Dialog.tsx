import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { trapTabKey } from '../../lib/domFocus';

interface DialogProps {
  title: string;
  /** The text under the title. */
  description: ReactNode;
  /** Esc. */
  onCancel: () => void;
  /** Focused when the dialog opens; without it the dialog itself. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/** A small modal question: a title, a body and buttons. Keeps Tab inside and lets Esc cancel. */
export default function Dialog({ title, description, onCancel, initialFocusRef, children }: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  });

  useEffect(() => {
    (initialFocusRef?.current ?? dialogRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancel.current();
      else if (dialogRef.current) trapTabKey(e, dialogRef.current);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [initialFocusRef]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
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
