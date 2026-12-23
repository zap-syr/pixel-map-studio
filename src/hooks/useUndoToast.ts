/** What every undo toast needs besides its box: the keyboard shortcut and the announcement. */
import { useEffect, useState } from 'react';
import { isMacPlatform } from '../components/ui/textHelpers';
import { describeDeletion, type Deletion } from '../lib/deletion';
import { isTextEntry } from '../lib/domFocus';
import { matchesModShortcut } from '../lib/shortcuts';

/**
 * Ctrl/Cmd+Z while there is something to undo; text fields keep their own undo. `blocked` says that the keys
 * belong to something else at the moment.
 */
export function useUndoShortcut(deletion: Deletion | null, undo: (keyboard: boolean) => void, blocked?: () => boolean) {
  useEffect(() => {
    if (!deletion) return;
    const mac = isMacPlatform();
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !matchesModShortcut(e, 'z', mac) || blocked?.()) return;
      if (e.target instanceof HTMLElement && isTextEntry(e.target)) return;
      e.preventDefault();
      if (!e.repeat) undo(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deletion, undo, blocked]);
}

/** The text of a live region that announces a deletion. */
export function useDeletionAnnouncement(deletion: Deletion | null): string {
  // Filled a frame after the deletion: the region is empty in between, so the same text is announced again
  const [announced, setAnnounced] = useState({ id: 0, text: '' });
  useEffect(() => {
    if (!deletion) return;
    const { before, name, after } = describeDeletion(deletion);
    const frame = requestAnimationFrame(() => setAnnounced({ id: deletion.id, text: `${before}${name}${after}` }));
    return () => cancelAnimationFrame(frame);
  }, [deletion]);
  return announced.id === deletion?.id ? announced.text : '';
}
