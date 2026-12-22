import { useCallback, useEffect, useRef, useState, type FocusEvent, type MouseEvent } from 'react';
import { X } from 'lucide-react';
import { describeDeletion, type Deletion } from '../lib/deletion';
import { isModalOpen, isTextEntry } from '../lib/domFocus';
import { findScreenRow, revealInList } from '../lib/listScroll';
import { matchesModShortcut } from '../lib/shortcuts';
import { useCanvasUi } from '../store/useCanvasUi';
import { usePatterns } from '../store/usePatterns';
import { useProject } from '../store/useProject';
import { useScreensUi } from '../store/useScreensUi';
import { useSurfaces } from '../store/useSurfaces';
import { useSurfacesUi } from '../store/useSurfacesUi';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';
import { isMacPlatform } from './ui/textHelpers';
import type { ScreenLayout } from '../types/screenGroup';

const TOAST_MS = 8000;

type ListKind = 'screens' | 'canvases' | 'surfaces' | 'projectors';

/** The sidebar lists; only one is on screen at a time. */
const LIST_SELECTORS: Record<ListKind, string> = {
  screens: '[aria-label="Screens list"]',
  canvases: '[aria-label="Canvases list"]',
  surfaces: '[aria-label="Surfaces list"]',
  projectors: '[aria-label="Projectors list"]',
};

const LISTS_SELECTOR = Object.values(LIST_SELECTORS).join(', ');

interface ListState {
  layout: ScreenLayout;
  activeId: string;
  activeSurfaceId: string;
}

/** The row of what an undo brought back into this list; null when it restored nothing that the list shows. */
function findRestoredRow(list: HTMLElement, kind: ListKind, deletion: Deletion, state: ListState) {
  const { layout, activeId, activeSurfaceId } = state;
  // In the Projectors list a restored surface is the header of its group
  if (kind === 'surfaces' || kind === 'projectors') {
    if (deletion.kind !== 'surfaces') return null;
    const surface = deletion.surfaces.find((s) => s.id === activeSurfaceId) ?? deletion.surfaces[0];
    return surface ? list.querySelector<HTMLElement>(`[data-surface-id="${surface.id}"] [data-row-main]`) : null;
  }
  if (kind === 'screens') {
    if (deletion.kind !== 'screens') return null;
    // The active screen when it is among the restored ones, else the first of them in list order
    const screen = deletion.screens.find((p) => p.id === activeId) ?? deletion.screens[0];
    return screen ? findScreenRow(list, layout, screen.id) : null;
  }
  if (deletion.kind === 'screens' || deletion.kind === 'surfaces') return null;
  const canvasId = deletion.kind === 'canvas' ? deletion.canvas.id : deletion.places[0]?.canvasId;
  return list.querySelector<HTMLElement>(`[data-canvas-id="${canvasId}"] [data-row-main]`);
}

/**
 * After an undo (`deletion`) or a keyboard dismiss (null): scrolls the restored row into view and focuses it
 * with `takeFocus`, in whichever list is on screen (that of the current view). When nothing in that list was
 * restored, the active row only stands in for a lost focus: the list does not scroll, and a focus that is
 * already on one of its rows stays there.
 */
function showListRow(deletion: Deletion | null, state: ListState, takeFocus: boolean) {
  const kind = (Object.keys(LIST_SELECTORS) as ListKind[]).find((k) => document.querySelector(LIST_SELECTORS[k]));
  const list = kind && document.querySelector<HTMLElement>(LIST_SELECTORS[kind]);
  if (!kind || !list) return;
  const restored = deletion && findRestoredRow(list, kind, deletion, state);
  const row =
    restored ??
    (kind === 'screens'
      ? findScreenRow(list, state.layout, state.activeId)
      : list.querySelector<HTMLElement>('[aria-current="true"][data-row-main]'));
  if (!row) return;
  const standIn = deletion !== null && !restored;
  if (takeFocus && !(standIn && list.contains(document.activeElement))) row.focus({ preventScroll: true });
  if (!standIn) revealInList(list, row);
}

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
  /** Hands the focus to the active list row (a keyboard dismiss with nowhere to return to). */
  onFocusActiveRow: () => void;
}

/** The floating box. It stays mounted while deletions replace each other, so a hover or focus keeps counting. */
function Toast({ deletion, onUndo, onDismiss, onTimeout, onFocusActiveRow }: ToastProps) {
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
    else onFocusActiveRow();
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

/**
 * The offer to undo the last deletion, floating over the work area 12 px above the zoom toolbar. It is rendered
 * once, outside the view switch, so it keeps its place and its timer when Screens and Canvas are switched.
 */
export default function UndoToast() {
  const { lastDeletion, undoDeletion, dismissDeletion } = useProject();
  const { activePattern, screenGroups, screenOrder } = usePatterns();
  const { setSelection } = useScreensUi();
  const { check } = useCanvasUi();
  const { activeSurface } = useSurfaces();
  const { setSelection: setSurfaceSelection } = useSurfacesUi();

  // The state after the next render, for the row lookup that runs then
  const listState: ListState = {
    activeId: activePattern.id,
    layout: { groups: screenGroups, order: screenOrder },
    activeSurfaceId: activeSurface.id,
  };
  const latest = useRef(listState);
  useEffect(() => {
    latest.current = listState;
  });

  const undo = useCallback((keyboard: boolean) => {
    if (!lastDeletion) return;
    if (lastDeletion.kind === 'screens' && lastDeletion.listSelection) {
      const { selected, anchorId } = lastDeletion.listSelection;
      // Stored for the screen that is active after the undo, otherwise the list would drop it
      const activeId = lastDeletion.activeId ?? activePattern.id;
      if (selected.includes(activeId)) setSelection(selected, anchorId, activeId);
    }
    if (lastDeletion.kind === 'surfaces' && lastDeletion.listSelection) {
      const { selected, anchorId } = lastDeletion.listSelection;
      const activeId = lastDeletion.activeSurfaceId ?? activeSurface.id;
      if (selected.includes(activeId)) setSurfaceSelection(selected, anchorId, activeId);
    }
    if (lastDeletion.kind === 'canvas' && lastDeletion.checked) check(lastDeletion.canvas.id);

    /*
     * The restored row is scrolled into view. It takes the focus when the focus is in a list, so that the list
     * keys act on the highlighted row. With the keyboard it also takes it from the toast or the body; a pointer
     * user with no focus keeps none, so a following Delete cannot remove what has just come back.
     */
    const focus = document.activeElement;
    const takeFocus =
      focus instanceof HTMLElement &&
      (focus.closest(LISTS_SELECTOR) !== null ||
        (keyboard && (focus === document.body || focus.closest('[data-undo-toast]') !== null)));
    undoDeletion(lastDeletion.id);
    requestAnimationFrame(() => showListRow(lastDeletion, latest.current, takeFocus));
  }, [lastDeletion, activePattern.id, activeSurface.id, setSelection, setSurfaceSelection, check, undoDeletion]);

  // Ctrl/Cmd+Z, only while there is something to undo; text fields keep their own undo
  useEffect(() => {
    if (!lastDeletion) return;
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !matchesModShortcut(e, 'z', mac) || isModalOpen()) return;
      if (e.target instanceof HTMLElement && isTextEntry(e.target)) return;
      e.preventDefault();
      if (!e.repeat) undo(true);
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
            onFocusActiveRow={() => showListRow(null, latest.current, true)}
          />
        </div>
      )}
    </>
  );
}
