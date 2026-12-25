import { useEffect, useMemo, useRef } from 'react';
import { Check, ChevronDown, ChevronRight, GripVertical, Plus, TriangleAlert, X } from 'lucide-react';
import { formatResolution } from '../lib/calc';
import { buildLibraryRows, formatScreenCount } from '../lib/canvasLibrary';
import { GROUP_DRAG_TYPE, PATTERN_DRAG_TYPE } from '../lib/dnd';
import { THEMES } from '../lib/themes';
import { usePatterns } from '../store/usePatterns';
import type { PatternConfig } from '../types/pattern';
import Button from './ui/Button';
import IconButton from './ui/IconButton';
import Tooltip from './ui/Tooltip';
import SidebarSectionHeader from './SidebarSectionHeader';

/** Fixed width of the action column, so the resolutions line up whatever the row shows. */
const ACTION_SLOT = 'flex w-[5.5rem] shrink-0 items-center justify-end gap-1';

/** What a screen row shows and can do in the view that lists it. */
export interface ScreenRowState {
  /** Can be dragged onto the stage. */
  draggable: boolean;
  /** Has the Add button. */
  addable: boolean;
  /** Has the cross that takes it off. */
  removable: boolean;
  /** What is said about a screen that is already there. */
  status?: RowStatus;
  /** The screen of what is selected on the stage. */
  selected?: boolean;
}

interface RowStatus {
  text: string;
  warning?: boolean;
}

function Status({ status }: { status: RowStatus }) {
  return (
    <span className={`inline-flex items-center gap-1 text-caption ${status.warning ? 'text-warning' : 'text-fg-muted'}`}>
      {status.warning ? <TriangleAlert size={12} aria-hidden /> : <Check size={12} aria-hidden />}
      {status.text}
    </span>
  );
}

interface ScreenRowProps {
  pattern: PatternConfig;
  state: ScreenRowState;
  /** Where screens go, in words: "canvas" or "output". */
  target: string;
  /** Member of a group: indented under the group row with a guide line. */
  grouped: boolean;
  addBlocked?: string;
  onAdd: () => void;
  onRemove: () => void;
}

function ScreenRow({ pattern, state, target, grouped, addBlocked, onAdd, onRemove }: ScreenRowProps) {
  const name = pattern.screenName || 'Untitled';
  const theme = THEMES[pattern.colorTheme];
  const { draggable, addable, removable, status, selected = false } = state;

  return (
    <li
      draggable={draggable}
      onDragStart={(e) => {
        e.dataTransfer.setData(PATTERN_DRAG_TYPE, pattern.id);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      className={`flex min-h-row items-center gap-2 rounded-control pr-1 pl-2 transition-colors duration-(--dur-1) ${
        selected ? 'bg-selected' : 'hover:bg-hover'
      } ${draggable ? 'cursor-grab active:cursor-grabbing' : ''} ${grouped ? 'ml-4 rounded-l-none border-l border-line' : ''}`}
    >
      {/* Fixed 14 px slot: the grip on screens that can be dragged, an equal spacer on the others */}
      <span aria-hidden className="flex w-3.5 shrink-0 items-center justify-center text-fg-subtle">
        {draggable && <GripVertical size={14} />}
      </span>
      <Tooltip content={`${theme.label} theme`} className="shrink-0" passThrough>
        <span aria-hidden className="size-3 shrink-0 rounded-chip border border-white/20" style={{ backgroundColor: theme.main }} />
      </Tooltip>
      <Tooltip content={name} onlyWhenTruncated className="min-w-0 flex-1">
        <span className="w-full min-w-0 truncate text-body font-medium text-fg">{name}</span>
      </Tooltip>
      <span className="shrink-0 text-caption text-fg-subtle tabular">{formatResolution(pattern).replace('x', ' x ')}</span>
      <span className={ACTION_SLOT}>
        {status && <Status status={status} />}
        {removable && (
          <IconButton label={`Remove ${name} from ${target}`} icon={<X size={16} aria-hidden />} onClick={onRemove} danger />
        )}
        {addable && (
          <Tooltip content={addBlocked ?? ''} passThrough>
            <Button
              size="sm"
              variant="secondary"
              icon={<Plus size={14} aria-hidden />}
              disabled={addBlocked !== undefined}
              onClick={onAdd}
              aria-label={`Add ${name} to ${target}`}
            >
              Add
            </Button>
          </Tooltip>
        )}
      </span>
    </li>
  );
}

interface ScreenLibraryListProps {
  /** Screens that are there completely: "Add all" of a group leaves them out. */
  placed: ReadonlySet<string>;
  getRow: (pattern: PatternConfig) => ScreenRowState;
  target: 'canvas' | 'output';
  /** False where nothing can be added, as with no output to add to. */
  canAdd?: boolean;
  /** What a group with nothing left to add says. */
  completeText: string;
  /** Tooltip of "Add all", which also tells that the group row can be dragged. */
  dragGroupHint: string;
  /** Why nothing can be added just now: the Add buttons stand disabled and say it. */
  addBlocked?: string;
  onAdd: (patternId: string) => void;
  onRemove: (patternId: string) => void;
  getScroll: () => number;
  setScroll: (top: number) => void;
}

/**
 * "Project screens" library of the Canvas and Outputs views: the screens of the project (groups from the Screens
 * list, read-only structure) with Add buttons and HTML5 drag onto the stage. Fills the height between the list
 * above and the Selection section and scrolls on its own.
 */
export default function ScreenLibraryList({
  placed,
  getRow,
  target,
  canAdd = true,
  completeText,
  dragGroupHint,
  addBlocked,
  onAdd,
  onRemove,
  getScroll,
  setScroll,
}: ScreenLibraryListProps) {
  const { patterns, screenGroups, screenOrder, toggleGroup } = usePatterns();
  const listRef = useRef<HTMLUListElement | null>(null);
  const rows = useMemo(
    () => buildLibraryRows(patterns, screenGroups, screenOrder, new Set(placed)),
    [patterns, screenGroups, screenOrder, placed],
  );

  // The list was scrolled before a view switch: put it back where it was
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = getScroll();
  }, [getScroll]);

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
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
        className="scroll-stable -mr-(--scrollbar-w) -ml-2 flex min-h-0 flex-1 flex-col pb-2"
      >
        {rows.map((row) => {
          if (row.kind === 'screen') {
            return (
              <ScreenRow
                key={row.pattern.id}
                pattern={row.pattern}
                state={getRow(row.pattern)}
                target={target}
                grouped={row.grouped}
                addBlocked={addBlocked}
                onAdd={() => onAdd(row.pattern.id)}
                onRemove={() => onRemove(row.pattern.id)}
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
          const draggable = canAdd && unplacedIds.length > 0;
          // A complete group says what is wrong with any of its screens, not only that they are there
          const complete = patterns
            .flatMap((p) => (group.screenIds.includes(p.id) ? (getRow(p).status ?? []) : []))
            .find((s) => s.warning) ?? { text: completeText };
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
                ) : draggable ? (
                  // The group row has no grip, so the hint about dragging it lives here
                  <Tooltip content={addBlocked ?? dragGroupHint} passThrough>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Plus size={14} aria-hidden />}
                      disabled={addBlocked !== undefined}
                      onClick={() => unplacedIds.forEach(onAdd)}
                      aria-label={`Add all ${formatScreenCount(unplacedIds.length)} of ${group.name || 'Group'} to ${target}`}
                    >
                      Add all
                    </Button>
                  </Tooltip>
                ) : unplacedIds.length === 0 ? (
                  <Status status={complete} />
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
    </>
  );
}
