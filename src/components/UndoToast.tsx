import { useCallback, useEffect, useRef, useState, type FocusEvent } from 'react';
import { X } from 'lucide-react';
import { describeDeletion, type Deletion } from '../lib/deletion';
import { isModalOpen, isTextEntry } from '../lib/domFocus';
import { revealInList } from '../lib/listScroll';
import { matchesModShortcut } from '../lib/shortcuts';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import { useScreensUi } from '../store/useScreensUi';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';
import { isMacPlatform } from './ui/textHelpers';

const TOAST_MS = 8000;

const LISTS_SELECTOR = '[aria-label="Screens list"], [aria-label="Canvases list"]';

/**
 * Focuses the row of the restored (or active) object in whichever list is on screen: the Screens view has the
 * screens list, the Canvas view the canvases list.
 */
function focusListRow(canvasId: string | null) {
  const screens = document.querySelector<HTMLElement>('[aria-label="Screens list"]');
  const canvases = document.querySelector<HTMLElement>('[aria-label="Canvases list"]');
  const list = screens ?? canvases;
  if (!list) return;
  const row = screens
    ? // The active screen can be hidden in a collapsed group: the first row then
      (screens.querySelector<HTMLElement>('[aria-current="true"][data-row-main]') ??
      screens.querySelector<HTMLElement>('[data-row-main]'))
    : ((canvasId ? list.querySelector<HTMLElement>(`[data-canvas-id="${canvasId}"] [data-row-main]`) : null) ??
      list.querySelector<HTMLElement>('[aria-current="true"][data-row-main]'));
  if (!row) return;
  row.focus({ preventScroll: true });
  revealInList(list, row);
}

interface ToastProps {
  deletion: Deletion;
  onUndo: () => void;
  onDismiss: () => void;
  onTimeout: () => void;
}

/** The floating box. It stays mounted while deletions replace each other, so a hover or focus keeps counting. */
function Toast({ deletion, onUndo, onDismiss, onTimeout }: ToastProps) {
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

  const dismiss = () => {
    const back = cameFrom.current;
    onDismiss();
    if (back?.isConnected) back.focus();
    else focusListRow(null);
  };

  const text = describeDeletion(deletion);

  return (
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={(e) => {
        if (e.relatedTarget instanceof HTMLElement && !e.currentTarget.contains(e.relatedTarget)) {
          cameFrom.current = e.relatedTarget;
        }
        setFocused(true);
      }}
      onBlur={onBlur}
      className="pointer-events-auto flex max-w-md min-w-0 items-center gap-2 rounded-panel border border-popover bg-raised py-1.5 pr-1.5 pl-3 text-body text-fg shadow-popover"
    >
      <p className="flex min-w-0 overflow-hidden whitespace-pre">
        {/* The name gives way first; in a very narrow work area the words around it are cut off too */}
        <span className="min-w-0 truncate">{text.before}</span>
        {text.name && (
          <Tooltip content={text.name} onlyWhenTruncated className="min-w-0 shrink-[1000]">
            <span className="min-w-0 truncate">{text.name}</span>
          </Tooltip>
        )}
        <span className="min-w-0 truncate">{text.after}</span>
      </p>
      <Tooltip content="Restore" shortcut="Ctrl+Z" passThrough className="shrink-0">
        <Button variant="ghost" size="sm" className="text-accent! hover:text-accent!" onClick={onUndo}>
          Undo
        </Button>
      </Tooltip>
      <IconButton label="Dismiss" icon={<X size={16} aria-hidden />} onClick={dismiss} />
    </div>
  );
}

/**
 * The offer to undo the last deletion, floating over the work area 12 px above the zoom toolbar. It is rendered
 * once, outside the view switch, so it keeps its place and its timer when Screens and Canvas are switched.
 */
export default function UndoToast() {
  const { lastDeletion, undoDeletion, dismissDeletion } = useProject();
  const { activePattern } = usePatterns();
  const { setSelection } = useScreensUi();
  const { check } = useCanvasUi();

  const undo = useCallback(() => {
    if (!lastDeletion) return;
    if (lastDeletion.kind === 'screens' && lastDeletion.listSelection) {
      const { selected, anchorId } = lastDeletion.listSelection;
      // Stored for the screen that is active after the undo, otherwise the list would drop it
      const activeId = lastDeletion.activeId ?? activePattern.id;
      if (selected.includes(activeId)) setSelection(selected, anchorId, activeId);
    }
    if (lastDeletion.kind === 'canvas' && lastDeletion.checked) check(lastDeletion.canvas.id);

    // Focus moves to the restored row unless the user is busy with some other control
    const focus = document.activeElement;
    const moveFocus =
      !(focus instanceof HTMLElement) || focus === document.body || focus.closest(`[data-undo-toast], ${LISTS_SELECTOR}`);
    const canvasId = lastDeletion.kind === 'canvas' ? lastDeletion.canvas.id : null;
    undoDeletion(lastDeletion.id);
    if (moveFocus) requestAnimationFrame(() => focusListRow(canvasId));
  }, [lastDeletion, activePattern.id, setSelection, check, undoDeletion]);

  // Ctrl/Cmd+Z, only while there is something to undo; text fields keep their own undo
  useEffect(() => {
    if (!lastDeletion) return;
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !matchesModShortcut(e, 'z', mac) || isModalOpen()) return;
      if (e.target instanceof HTMLElement && isTextEntry(e.target)) return;
      e.preventDefault();
      if (!e.repeat) undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lastDeletion, undo]);

  // Filled a frame after the deletion: the region is empty in between, so the same text is announced again
  const [announced, setAnnounced] = useState({ id: 0, text: '' });
  useEffect(() => {
    if (!lastDeletion) return;
    const { before, name, after } = describeDeletion(lastDeletion);
    const frame = requestAnimationFrame(() => setAnnounced({ id: lastDeletion.id, text: `${before}${name}${after}` }));
    return () => cancelAnimationFrame(frame);
  }, [lastDeletion]);

  return (
    <>
      <p role="status" className="sr-only">
        {announced.id === lastDeletion?.id ? announced.text : ''}
      </p>
      {lastDeletion && (
        // 88 px: the 28 px status bar, 12 px, the 36 px zoom toolbar and 12 px. Below menus (70) and modals (50).
        <div data-undo-toast="" className="pointer-events-none absolute inset-x-0 bottom-22 z-45 flex justify-center px-3">
          <Toast
            deletion={lastDeletion}
            onUndo={undo}
            onDismiss={() => dismissDeletion(lastDeletion.id)}
            onTimeout={() => dismissDeletion(lastDeletion.id)}
          />
        </div>
      )}
    </>
  );
}
