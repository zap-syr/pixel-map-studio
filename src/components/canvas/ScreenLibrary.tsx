import { useEffect, useMemo, useRef } from 'react';
import { Check, ChevronDown, ChevronRight, GripVertical, Plus, X } from 'lucide-react';
import { formatResolution } from '../../lib/calc';
import { buildLibraryRows, formatScreenCount } from '../../lib/canvasLibrary';
import { GROUP_DRAG_TYPE, PATTERN_DRAG_TYPE } from '../../lib/dnd';
import { THEMES } from '../../lib/themes';
import { useCanvases } from '../../store/useCanvases';
import { useCanvasUi } from '../../store/useCanvasUi';
import { usePatterns } from '../../store/usePatterns';
import type { PatternConfig } from '../../types/pattern';
import Button from '../ui/Button';
import IconButton from '../ui/IconButton';
import Tooltip from '../ui/Tooltip';
import SidebarSectionHeader from '../SidebarSectionHeader';

/** Fixed width of the action column, so the resolutions line up whatever the row shows. */
const ACTION_SLOT = 'flex w-[5.5rem] shrink-0 items-center justify-end gap-1';

interface ScreenRowProps {
  pattern: PatternConfig;
  placed: boolean;
  /** Member of a group: indented under the group row with a guide line. */
  grouped: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

function ScreenRow({ pattern, placed, grouped, onAdd, onRemove }: ScreenRowProps) {
  const name = pattern.screenName || 'Untitled';
  const theme = THEMES[pattern.colorTheme];

  return (
    <li
      draggable={!placed}
      onDragStart={(e) => {
        e.dataTransfer.setData(PATTERN_DRAG_TYPE, pattern.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      className={`flex min-h-row items-center gap-2 rounded-control pr-1 pl-2 transition-colors duration-(--dur-1) hover:bg-hover ${
        placed ? '' : 'cursor-grab active:cursor-grabbing'
      } ${grouped ? 'ml-4 rounded-l-none border-l border-line' : ''}`}
    >
      {/* Fixed 14 px slot: the grip on screens that can be dragged, an equal spacer on the ones already added */}
      <span aria-hidden className="flex w-3.5 shrink-0 items-center justify-center text-fg-subtle">
        {!placed && <GripVertical size={14} />}
      </span>
      <Tooltip content={`${theme.label} theme`} className="shrink-0" passThrough>
        <span aria-hidden className="size-3 shrink-0 rounded-chip border border-white/20" style={{ backgroundColor: theme.main }} />
      </Tooltip>
      <Tooltip content={name} onlyWhenTruncated className="min-w-0 flex-1">
        <span className="w-full min-w-0 truncate text-body font-medium text-fg">{name}</span>
      </Tooltip>
      <span className="shrink-0 text-caption text-fg-subtle tabular">{formatResolution(pattern).replace('x', ' x ')}</span>
      <span className={ACTION_SLOT}>
        {placed ? (
          <>
            <span className="inline-flex items-center gap-1 text-caption text-fg-muted">
              <Check size={12} aria-hidden />
              Added
            </span>
            <IconButton label={`Remove ${name} from canvas`} icon={<X size={16} aria-hidden />} onClick={onRemove} danger />
          </>
        ) : (
          <Button size="sm" variant="secondary" icon={<Plus size={14} aria-hidden />} onClick={onAdd} aria-label={`Add ${name} to canvas`}>
            Add
          </Button>
        )}
      </span>
    </li>
  );
}

/**
 * "Project screens" library: the screens of the project (groups from the Screens list, read-only structure)
 * with Add buttons and HTML5 drag onto the canvas. Fills the height between the Canvases section and the
 * Selection section and scrolls on its own.
 */
export default function ScreenLibrary() {
  const { patterns, screenGroups, screenOrder, toggleGroup } = usePatterns();
  const { activeCanvas, addItem, removeItems } = useCanvases();
  const { getLibraryScroll, setLibraryScroll } = useCanvasUi();
  const listRef = useRef<HTMLUListElement | null>(null);

  const itemByPattern = useMemo(() => new Map(activeCanvas.items.map((i) => [i.patternId, i.id])), [activeCanvas.items]);
  const rows = useMemo(
    () => buildLibraryRows(patterns, screenGroups, screenOrder, new Set(itemByPattern.keys())),
    [patterns, screenGroups, screenOrder, itemByPattern],
  );

  // The list was scrolled before a Screens/Canvas switch: put it back where it was
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = getLibraryScroll();
  }, [getLibraryScroll]);

  const removeFromCanvas = (patternId: string) => {
    const itemId = itemByPattern.get(patternId);
    if (itemId) removeItems([itemId]);
  };

  return (
    <>
    {/* A 1 px box, not a border: a border is rounded to device pixels and would shift the header below it */}
    <div aria-hidden className="h-px shrink-0 bg-line" />
    {/* At least the header and 2.5 rows (the 4 px are the gap) */}
    <section
      aria-label="Project screens"
      className="pr-pad-gutter flex min-h-[calc(var(--space-section)/2+var(--control-h-sm)+var(--row-h)*2.5+4px)] min-w-0 flex-1 flex-col gap-1 pt-[calc(var(--space-section)/2)] pl-pad"
    >
      <SidebarSectionHeader title="Project screens" count={patterns.length} />
      <ul
        ref={listRef}
        onScroll={(e) => setLibraryScroll(e.currentTarget.scrollTop)}
        className="scroll-stable -mr-(--scrollbar-w) -ml-2 flex min-h-0 flex-1 flex-col pb-2"
      >
        {rows.map((row) => {
          if (row.kind === 'screen') {
            return (
              <ScreenRow
                key={row.pattern.id}
                pattern={row.pattern}
                placed={row.placed}
                grouped={row.grouped}
                onAdd={() => addItem(row.pattern.id)}
                onRemove={() => removeFromCanvas(row.pattern.id)}
              />
            );
          }
          if (row.kind === 'empty-group') {
            return (
              <li key={`empty-${row.groupId}`} className="ml-4 flex min-h-row items-center border-l border-line pl-4 text-caption text-fg-subtle">
                No screens in this group
              </li>
            );
          }
          const { group, memberCount, unplacedIds } = row;
          const draggable = unplacedIds.length > 0;
          return (
            <li
              key={group.id}
              draggable={draggable}
              onDragStart={(e) => {
                e.dataTransfer.setData(GROUP_DRAG_TYPE, group.id);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className={`flex min-h-row items-center gap-2 rounded-control pr-1 pl-1 hover:bg-hover ${
                draggable ? 'cursor-grab active:cursor-grabbing' : ''
              }`}
            >
              <Tooltip content={group.name} onlyWhenTruncated className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!group.collapsed}
                  aria-label={`${group.name || 'Group'}, ${formatScreenCount(memberCount)}`}
                  className="flex min-h-row min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left focus-visible:outline-offset-[-2px]"
                >
                  {group.collapsed ? (
                    <ChevronRight size={16} aria-hidden className="shrink-0 text-fg-muted" />
                  ) : (
                    <ChevronDown size={16} aria-hidden className="shrink-0 text-fg-muted" />
                  )}
                  <span className="min-w-0 truncate text-body font-semibold text-fg">{group.name || 'Group'}</span>
                  <span className="shrink-0 text-caption text-fg-subtle tabular">{memberCount}</span>
                </button>
              </Tooltip>
              <span className={ACTION_SLOT}>
                {memberCount === 0 ? (
                  <span className="text-caption text-fg-subtle">Empty</span>
                ) : unplacedIds.length > 0 ? (
                  // The group row has no grip, so the hint about dragging it lives here
                  <Tooltip content="Or drag the group row onto the canvas" passThrough>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Plus size={14} aria-hidden />}
                      onClick={() => unplacedIds.forEach((id) => addItem(id))}
                      aria-label={`Add all ${formatScreenCount(unplacedIds.length)} of ${group.name || 'Group'} to canvas`}
                    >
                      Add all
                    </Button>
                  </Tooltip>
                ) : (
                  <span className="inline-flex items-center gap-1 text-caption text-fg-muted">
                    <Check size={12} aria-hidden />
                    Added
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
    </>
  );
}
