import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import { describeDeletion, type Deletion } from '../lib/deletion';
import { isTextEntry } from '../lib/domFocus';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';

const TOAST_MS = 8000;

/** A click made with Enter or Space has no click count. */
const fromKeyboard = (e: MouseEvent) => e.detail === 0;

/**
 * A pointer press on the toast leaves the focus where it is, so a later key press acts on the same thing as
 * before. A text field is the exception: it must still lose the focus, which commits what was typed.
 */
function keepFocus(e: MouseEvent) {
  const focus = document.activeElement;
  if (!(focus instanceof HTMLElement && isTextEntry(focus))) e.preventDefault();
}

interface ToastProps {
  deletion: Deletion;
  onUndo: (keyboard: boolean) => void;
  onDismiss: () => void;
  onTimeout: () => void;
  /** Takes the focus on a keyboard dismiss with nowhere to return to. */
  onLostFocus: () => void;
}

/** The floating box. It stays mounted while deletions replace each other, so a hover or focus keeps counting. */
export default function UndoToastBox({ deletion, onUndo, onDismiss, onTimeout, onLostFocus }: ToastProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  /** Where the focus was before it came in, to give it back on Dismiss. */
  const cameFrom = useRef<HTMLElement | null>(null);
  const clock = useRef({ id: deletion.id, left: TOAST_MS });
  const latestTimeout = useRef(onTimeout);
  useEffect(() => {
    latestTimeout.current = onTimeout;
  });

  // Counts down only while nothing is on the toast; a new deletion starts from the full time again
  useEffect(() => {
    if (clock.current.id !== deletion.id) clock.current = { id: deletion.id, left: TOAST_MS };
    if (paused) return;
    const current = clock.current;
    const started = performance.now();
    const timer = setTimeout(() => latestTimeout.current(), current.left);
    return () => {
      clearTimeout(timer);
      current.left = Math.max(0, current.left - (performance.now() - started));
    };
  }, [deletion.id, paused]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget)) setFocused(false);
  };

  // Only a keyboard dismiss moves the focus; a pointer one leaves focus and scroll alone
  const dismiss = (e: MouseEvent) => {
    const back = cameFrom.current;
    onDismiss();
    if (!fromKeyboard(e)) return;
    if (back?.isConnected) back.focus();
    else onLostFocus();
  };

  const text = describeDeletion(deletion);

  return (
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onMouseDown={keepFocus}
      onFocus={(e) => {
        // Every entry replaces the return target, also when there is none
        if (!e.currentTarget.contains(e.relatedTarget)) {
          cameFrom.current = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
        }
        setFocused(true);
      }}
      onBlur={onBlur}
      className="pointer-events-auto flex max-w-md min-w-0 items-center gap-2 rounded-panel border border-popover bg-raised py-1.5 pr-1.5 pl-3 text-body text-fg shadow-popover"
    >
      <p className="flex min-w-0 overflow-hidden whitespace-pre">
        {/* Only the name shrinks */}
        <span className="shrink-0">{text.before}</span>
        {text.name && (
          <Tooltip content={text.name} onlyWhenTruncated className="min-w-0">
            <span className="min-w-0 truncate">{text.name}</span>
          </Tooltip>
        )}
        <span className="shrink-0">{text.after}</span>
      </p>
      <Tooltip content="Restore" shortcut="Ctrl+Z" passThrough className="shrink-0">
        <Button variant="ghost" size="sm" className="text-accent! hover:text-accent!" onClick={(e) => onUndo(fromKeyboard(e))}>
          Undo
        </Button>
      </Tooltip>
      <IconButton label="Dismiss" icon={<X size={16} aria-hidden />} onClick={dismiss} />
    </div>
  );
}
