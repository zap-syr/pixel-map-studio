import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { Pencil } from 'lucide-react';
import { MAX_NAME_LENGTH } from '../../lib/fileFields';
import Menu, { type MenuEntry } from './Menu';
import { resolveRename } from './textHelpers';
import Tooltip from './Tooltip';

interface ListRowProps {
  label: string;
  /** Slot before the label: checkbox, swatch, icon. Clicks here never select the row. */
  leading?: ReactNode;
  /** Right-aligned secondary text (for example a resolution). */
  meta?: ReactNode;
  /** Persistent actions before the "..." menu. */
  trailing?: ReactNode;
  /** The current item (accent bar). */
  active?: boolean;
  /** Part of a multi-selection. */
  selected?: boolean;
  /** Row click; the event is passed so callers can read Ctrl/Cmd and Shift. */
  onSelect?: (e: MouseEvent<HTMLButtonElement>) => void;
  /** Enables inline rename (double-click, F2 or the menu item). */
  onRename?: (name: string) => void;
  /** A blank name is passed on too, for items that then go back to a default name. */
  renameToBlank?: boolean;
  /** Items of the "..." menu; a Rename item is added in front when onRename is set. */
  menuItems?: ReadonlyArray<MenuEntry>;
  menuLabel?: string;
  /** Opens the row in rename mode when it mounts (a freshly created item). */
  renameOnMount?: boolean;
  className?: string;
}

/**
 * Generic list row: [leading] [label] [meta] [trailing] [...]. The kebab menu is always visible so rename and
 * delete do not depend on hover. Inline rename: Enter or blur commits, Escape cancels, a blank name restores.
 */
export default function ListRow({
  label,
  leading,
  meta,
  trailing,
  active = false,
  selected = false,
  onSelect,
  onRename,
  renameToBlank = false,
  menuItems = [],
  menuLabel,
  renameOnMount = false,
  className = '',
}: ListRowProps) {
  const [editing, setEditing] = useState(renameOnMount && onRename !== undefined);
  const [draft, setDraft] = useState(label);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mainRef = useRef<HTMLButtonElement | null>(null);
  // Set once Enter or Escape handled the edit, so the blur caused by unmounting does not commit again
  const finished = useRef(false);
  const refocusMain = useRef(false);

  const startRename = () => {
    if (!onRename) return;
    setDraft(label);
    setEditing(true);
  };

  useEffect(() => {
    if (editing) {
      finished.current = false;
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (refocusMain.current) {
      refocusMain.current = false;
      mainRef.current?.focus();
    }
  }, [editing]);

  const finish = (commit: boolean, refocus: boolean) => {
    if (finished.current) return;
    finished.current = true;
    refocusMain.current = refocus;
    if (commit) {
      const next = resolveRename(label, draft);
      if (next) onRename?.(next);
      else if (renameToBlank && draft.trim() === '') onRename?.('');
    }
    setEditing(false);
  };

  const onInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    // Enter and Escape belong to the IME while a composition is in progress
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true, true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      finish(false, true);
    }
  };

  const entries: ReadonlyArray<MenuEntry> = onRename
    ? [{ type: 'item', id: 'rename', label: 'Rename', icon: <Pencil size={16} aria-hidden />, shortcut: 'F2', onSelect: startRename }, ...menuItems]
    : menuItems;

  return (
    <div
      className={`relative flex min-h-row items-center gap-2 rounded-control pr-1 pl-2 transition-colors duration-(--dur-1) ${
        selected ? 'bg-selected' : 'hover:bg-hover'
      } ${active ? 'before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-primary' : ''} ${className}`}
    >
      {leading}
      {editing ? (
        <input
          ref={inputRef}
          value={draft}
          // A longer name would be cut when the project is loaded
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onInputKeyDown}
          onBlur={() => finish(true, false)}
          aria-label={`Rename ${label}`}
          className="h-control-sm min-w-0 flex-1 rounded-control-sm border border-accent bg-field px-2 text-body font-medium text-fg"
        />
      ) : (
        <Tooltip content={label} onlyWhenTruncated className="min-w-0 flex-1 self-stretch">
          <button
            ref={mainRef}
            type="button"
            data-row-main=""
            onClick={onSelect}
            onDoubleClick={startRename}
            onKeyDown={(e) => {
              if (e.key === 'F2' && onRename) {
                e.preventDefault();
                startRename();
              }
            }}
            aria-current={active ? 'true' : undefined}
            // -mx-1 px-1: the inset focus ring stands clear of the text, which stays where it was
            className="-mx-1 flex min-h-row min-w-0 flex-1 cursor-pointer items-center gap-2 px-1 text-left text-body font-medium text-fg focus-visible:outline-offset-[-2px]"
          >
            <span className="min-w-0 flex-1 truncate">{label}</span>
            {meta !== undefined && (
              <span className={`shrink-0 text-caption tabular ${active || selected ? 'text-fg-muted' : 'text-fg-subtle'}`}>{meta}</span>
            )}
          </button>
        </Tooltip>
      )}
      {trailing}
      {entries.length > 0 && <Menu items={entries} label={menuLabel ?? `Actions for ${label}`} />}
    </div>
  );
}
