/** What every undo toast needs besides its box: the announcement. */
import { useEffect, useState } from 'react';
import { describeDeletion, type Deletion } from '../lib/deletion';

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
