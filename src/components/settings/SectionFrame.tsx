import { useRef, useState, type ReactNode } from 'react';
import Button from '../ui/Button';
import { unavailableClass } from '../ui/styles';

interface SectionFrameProps {
  title: string;
  /** What the section holds now: after a reset or a removal, the next change ends the offer to take it back. */
  values: unknown;
  /** There is nothing to reset. */
  isDefault: boolean;
  /** Puts the section back to the defaults; the result undoes that. */
  onReset: () => (() => void) | Promise<() => void>;
  /** What is said after a reset. */
  message: string;
  /** A body that removes things gets `offer`, to offer the undo of that where the one of a reset is. */
  children: ReactNode | ((offer: Offer) => ReactNode);
}

type Offer = (message: string, undo: () => void) => void;

/** Title, body and footer of a section: the same places in every one, so nothing moves from section to section. */
export default function SectionFrame({ title, values, isDefault, onReset, message, children }: SectionFrameProps) {
  const key = JSON.stringify(values);
  const [done, setDone] = useState<{ message: string; undo: () => void; key?: string } | null>(null);
  const resetRef = useRef<HTMLButtonElement | null>(null);
  // The values after the reset are those of the first render that has it
  if (done && done.key === undefined) setDone({ ...done, key });
  else if (done && done.key !== key) setDone(null);

  const reset = async () => {
    if (isDefault) return;
    const undo = await onReset();
    setDone({ message, undo });
  };
  const offer: Offer = (text, undo) => setDone({ message: text, undo });

  return (
    <>
      <div className="flex h-11 shrink-0 items-center border-b border-line px-6">
        <h3 className="text-title font-semibold text-fg">{title}</h3>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4">
        {typeof children === 'function' ? children(offer) : children}
      </div>
      <div className="flex h-13 shrink-0 items-center gap-4 border-t border-line px-6">
        <Button
          ref={resetRef}
          size="sm"
          className={`w-28 ${unavailableClass}`}
          aria-disabled={isDefault}
          onClick={() => void reset()}
        >
          Reset section
        </Button>
        <p role="status" className="min-w-0 truncate text-caption text-fg-muted">
          {done?.message}
        </p>
        {done && (
          <Button
            variant="ghost"
            size="sm"
            className="text-accent! hover:text-accent!"
            onClick={() => {
              done.undo();
              setDone(null);
              // This button leaves: the keyboard stays in the footer
              resetRef.current?.focus();
            }}
          >
            Undo
          </Button>
        )}
      </div>
    </>
  );
}
