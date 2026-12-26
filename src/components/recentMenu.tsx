/** The rows of "Open recent" in the File menu. What a row does is added by the menu. */
import { Check, TriangleAlert } from 'lucide-react';
import { clearRecentLabel, NO_RECENT_LABEL } from '../lib/fileCommands';
import type { RecentFile } from '../types/desktop';
import type { MenuItem } from './ui/Menu';

export const CLEAR_RECENT_ID = 'clear-recent';

export type RecentRow = Omit<MenuItem, 'onSelect'> | { type: 'separator'; id: string };

/** The check of the open project and the mark of a missing file share the place of the icon. */
function mark({ current, missing }: RecentFile) {
  if (current) return <Check size={16} aria-hidden className="text-fg-muted" />;
  if (!missing) return null;
  return (
    <>
      <TriangleAlert size={16} aria-hidden className="text-warning" />
      <span className="sr-only">Not found: </span>
    </>
  );
}

const fileRow = (file: RecentFile): RecentRow => ({
  type: 'item',
  id: file.id,
  label: file.name,
  detail: file.folder && `- ${file.folder}`,
  tooltip: file.path,
  icon: mark(file),
  // The project on screen is open already
  ...(file.current && { kind: 'checkbox', checked: true, disabled: true }),
  dimmed: file.missing,
});

export function recentRows(files: readonly RecentFile[]): RecentRow[] {
  const none: RecentRow = { type: 'item', id: 'no-recent', label: NO_RECENT_LABEL, disabled: true };
  return [
    ...(files.length > 0 ? files.map(fileRow) : [none]),
    { type: 'separator', id: 'before-clear' },
    { type: 'item', id: CLEAR_RECENT_ID, label: clearRecentLabel(false), disabled: files.length === 0 },
  ];
}
