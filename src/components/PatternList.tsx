import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, FolderInput, FolderOutput, FolderPlus, Plus, Trash2, Ungroup } from 'lucide-react';
import { getTotalResolution } from '../lib/calc';
import { findScreenRow, revealInList } from '../lib/listScroll';
import { getDropIndicator, resolveDropTarget, type DragSource, type DropHit, type DropIndicator } from '../lib/screenDrop';
import { findGroupOf } from '../lib/screenGroups';
import { getStepMove, type StepDirection } from '../lib/screenReorder';
import {
  collapseSelection,
  getDeletionIds,
  getRowTargets,
  getSelectAllState,
  selectAllScreens,
  selectMany,
  selectOnly,
  selectRange,
  stepActive,
  toggleMany,
  toggleSelection,
} from '../lib/screenSelection';
import { getListKeyAction, isRowTarget } from '../lib/listKeys';
import { useEditTarget } from '../hooks/useEditTarget';
import { useListScroll } from '../hooks/useListScroll';
import { useScreenSelection } from '../hooks/useScreenSelection';
import { runHeld } from '../store/historyStamp';
import { usePatterns } from '../store/usePatterns';
import { useScreensUi } from '../store/useScreensUi';
import type { PatternConfig } from '../types/pattern';
import type { DropTarget } from '../types/screenGroup';
import ListSection from './ListSection';
import ThemeSwatch from './ThemeSwatch';
import Checkbox from './ui/Checkbox';
import IconButton from './ui/IconButton';
import ListRow from './ui/ListRow';
import type { MenuEntry } from './ui/Menu';
import { isMacPlatform } from './ui/textHelpers';

/** dataTransfer type of a drag inside the screens list (not accepted anywhere else). */
const LIST_DRAG_TYPE = 'application/x-screenmap-screens-list';

interface DropState {
  target: DropTarget;
  indicator: DropIndicator;
}

function isTextInput(el: EventTarget | null): boolean {
  return el instanceof HTMLInputElement && el.type !== 'checkbox';
}

/** Insertion line drawn in the gap before or after a row. */
function DropLine({ at }: { at: 'before' | 'after' }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-x-1 z-10 h-0.5 rounded-full bg-accent ${at === 'before' ? '-top-px' : '-bottom-px'}`}
    />
  );
}

export default function PatternList() {
  const {
    patterns,
    screenGroups,
    screenOrder,
    addPattern,
    duplicatePattern,
    removePatterns,
    createGroup,
    renameGroup,
    toggleGroup,
    ungroup,
    moveScreens,
    moveGroup,
    updatePattern,
  } = usePatterns();
  const { allIds, visibleIds, selectedIds, anchorId, activeId, apply } = useScreenSelection();
  const { getListScroll, setListScroll } = useScreensUi();

  const listRef = useRef<HTMLUListElement | null>(null);
  const dragRef = useRef<DragSource | null>(null);
  const dropRef = useRef<DropState | null>(null);
  const checkboxShift = useRef(false);
  const [dragging, setDragging] = useState<ReadonlySet<string>>(new Set());
  const [drop, setDrop] = useState<DropState | null>(null);
  const [newGroupId, setNewGroupId] = useState<string | null>(null);
  // Spoken after a keyboard move (the new place is not otherwise announced)
  const [announcement, setAnnouncement] = useState('');
  const announceFrame = useRef(0);
  /** Clears the live region first, so the same text spoken twice in a row ("Already first") is announced again. */
  const announce = (text: string) => {
    cancelAnimationFrame(announceFrame.current);
    setAnnouncement('');
    announceFrame.current = requestAnimationFrame(() => setAnnouncement(text));
  };
  useEffect(() => () => cancelAnimationFrame(announceFrame.current), []);

  const layout = useMemo(() => ({ groups: screenGroups, order: screenOrder }), [screenGroups, screenOrder]);
  const byId = useMemo(() => new Map(patterns.map((p) => [p.id, p])), [patterns]);

  const multi = selectedIds.length >= 2;
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  /** Shown as checked: with a single selected screen no box is ticked (that is "no multi-selection"). */
  const isChecked = (id: string) => multi && selectedSet.has(id);
  // Counted against every screen: hidden unselected ones keep the box at "some"
  const selectAllState = getSelectAllState(patterns.length, selectedIds.length);
  const canDelete = patterns.length > 1;

  // The new group opens in rename mode once; afterwards the flag is not needed any more
  useEffect(() => {
    if (newGroupId === null) return;
    const frame = requestAnimationFrame(() => setNewGroupId(null));
    return () => cancelAnimationFrame(frame);
  }, [newGroupId]);

  // The newest active screen and layout for callbacks that run after the next render (focus after a delete)
  const latest = useRef({ activeId, layout });
  useEffect(() => {
    latest.current = { activeId, layout };
  }, [activeId, layout]);

  const onScroll = useListScroll({
    listRef,
    getScroll: getListScroll,
    setScroll: setListScroll,
    activeId,
    rowAttribute: 'data-screen-id',
  });

  /**
   * Screens an action on this row applies to: the whole multi-selection when the row is part of it. The
   * selection holds visible screens only, so nothing hidden in a collapsed group is ever included.
   */
  const rowTargets = (id: string): string[] => getRowTargets(selectedIds, id);

  /**
   * Focuses the main button of a row and shows it. A row moved with the keyboard keeps its focus, so focus()
   * alone would not scroll to its new place.
   */
  const focusAndReveal = (row: HTMLElement | null | undefined) => {
    row?.focus();
    if (row && listRef.current) revealInList(listRef.current, row);
  };

  const focusRow = (id: string) => {
    requestAnimationFrame(() => {
      focusAndReveal(listRef.current?.querySelector<HTMLElement>(`[data-screen-id="${id}"] [data-row-main]`));
    });
  };

  const focusGroupRow = (id: string) => {
    requestAnimationFrame(() => {
      focusAndReveal(listRef.current?.querySelector<HTMLElement>(`[data-group-id="${id}"] [data-row-main]`));
    });
  };

  /** Focus follows a screen moved by a menu action; inside a collapsed group the row is hidden, so the group header gets it. */
  const focusMoved = (rowId: string, groupId?: string) => {
    requestAnimationFrame(() => {
      const list = listRef.current;
      const row = list?.querySelector<HTMLElement>(`[data-screen-id="${rowId}"] [data-row-main]`);
      focusAndReveal(row ?? (groupId ? list?.querySelector<HTMLElement>(`[data-group-id="${groupId}"] [data-row-main]`) : null));
    });
  };

  const removeScreens = (ids: readonly string[]) => {
    const targets = getDeletionIds(allIds, ids, activeId);
    removePatterns(targets, { selected: selectedIds, anchorId });
    // The row that had the focus is gone; when the new active screen sits in a collapsed group, its header gets the focus
    requestAnimationFrame(() => {
      const list = listRef.current;
      if (list) findScreenRow(list, latest.current.layout, latest.current.activeId)?.focus();
    });
  };

  /** Duplicates the screens; the copies become the selection and the copy of the active screen the active one. */
  const duplicateScreens = (ids: readonly string[]) => {
    const copies: string[] = [];
    let activeCopy: string | null = null;
    for (const id of ids) {
      const copyId = duplicatePattern(id);
      if (copyId === null) continue;
      copies.push(copyId);
      if (id === activeId) activeCopy = copyId;
    }
    const next = activeCopy ?? copies[0];
    if (next === undefined) return;
    apply({ selected: copies, activeId: next, anchorId: next });
    focusRow(next);
  };

  /** Collapsing or expanding a group; the screens that disappear from view leave the selection. */
  const onToggleGroup = (groupId: string, memberIds: readonly string[], collapsed: boolean) => {
    if (!collapsed) {
      const kept = collapseSelection(selectedIds, activeId, memberIds);
      if (kept.length !== selectedIds.length) apply({ selected: kept, activeId, anchorId: activeId });
    }
    toggleGroup(groupId);
  };

  const groupScreens = (ids: readonly string[]) => {
    if (ids.length > 0) setNewGroupId(createGroup([...ids]));
  };

  // ---------- Keyboard reordering (Alt+Arrow and the menu items) ----------

  const stepScreensMove = (ids: readonly string[], rowId: string, direction: StepDirection) =>
    getStepMove(layout, { kind: 'screens', ids, rowId }, direction);

  /** Moves the screens one row within their level and keeps the focus on the row that was used. */
  const stepScreens = (ids: readonly string[], rowId: string, direction: StepDirection) => {
    const move = stepScreensMove(ids, rowId, direction);
    if (move?.kind !== 'screens') {
      announce(direction < 0 ? 'Already first' : 'Already last');
      return;
    }
    moveScreens(move.ids, move.target);
    focusRow(rowId);
    const name = move.ids.length > 1 ? `${move.ids.length} screens` : (byId.get(rowId)?.screenName || 'Untitled');
    announce(`${name} moved ${direction < 0 ? 'up' : 'down'}`);
  };

  const stepGroup = (groupId: string, direction: StepDirection) => {
    const move = getStepMove(layout, { kind: 'group', id: groupId }, direction);
    if (move?.kind !== 'group') {
      announce(direction < 0 ? 'Already first' : 'Already last');
      return;
    }
    moveGroup(move.id, move.target);
    focusGroupRow(groupId);
    announce(`${screenGroups.find((g) => g.id === groupId)?.name ?? 'Group'} moved ${direction < 0 ? 'up' : 'down'}`);
  };

  // ---------- Selection gestures ----------

  const onScreenClick = (id: string) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.shiftKey) apply(selectRange(allIds, visibleIds, selectedIds, anchorId, activeId, id, e.ctrlKey || e.metaKey));
    else if (e.ctrlKey || e.metaKey) apply(toggleSelection(allIds, selectedIds, activeId, id));
    else apply(selectOnly(id));
  };

  const onScreenCheckbox = (id: string) => {
    if (checkboxShift.current) apply(selectRange(allIds, visibleIds, selectedIds, anchorId, activeId, id, true));
    else apply(toggleSelection(allIds, selectedIds, activeId, id));
  };

  const onGroupClick = (members: readonly string[]) => (e: MouseEvent<HTMLButtonElement>) => {
    const change = e.ctrlKey || e.metaKey ? toggleMany(allIds, selectedIds, activeId, members) : selectMany(allIds, members);
    if (change) apply(change);
  };

  /** Select all: every screen of the project, opening the collapsed groups that hide some. */
  const selectEverything = () => {
    const { change, expand } = selectAllScreens(allIds, screenGroups, activeId);
    for (const id of expand) toggleGroup(id, false);
    apply(change);
  };

  const onSelectAll = () => {
    if (selectAllState === 'all') apply(selectOnly(activeId));
    else selectEverything();
  };

  // ---------- Edit menu ----------

  useEditTarget((focus) => {
    // As the keys do: on a focused row of the list its targets, else the selection
    const row = focus && listRef.current?.contains(focus) ? focus.closest<HTMLElement>('[data-screen-id]') : null;
    const targets = rowTargets(row?.dataset.screenId ?? activeId);
    return {
      duplicate: () => duplicateScreens(targets),
      delete: patterns.length > 1 ? () => removeScreens(targets) : null,
      selectAll: selectEverything,
    };
  });

  // ---------- Keyboard ----------

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const target = e.target as HTMLElement;
    // Portals (menus) bubble through React; only keys pressed inside the list are ours
    if (!e.currentTarget.contains(target) || e.defaultPrevented || isTextInput(target)) return;
    if (!isRowTarget(target)) return;
    const screenId = target.closest<HTMLElement>('[data-screen-id]')?.dataset.screenId;
    const mod = e.ctrlKey || e.metaKey;

    // Alt+Arrow moves the selected screens, or the focused group, one row (the keyboard alternative to dragging)
    if (e.altKey && !mod && !e.shiftKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const direction: StepDirection = e.key === 'ArrowUp' ? -1 : 1;
      const groupId = target.closest<HTMLElement>('[data-group-id]')?.dataset.groupId;
      // A held arrow is one step of the history
      if (screenId !== undefined) runHeld(e.repeat, () => stepScreens(rowTargets(screenId), screenId, direction));
      else if (groupId !== undefined) runHeld(e.repeat, () => stepGroup(groupId, direction));
      else return;
      e.preventDefault();
      return;
    }

    // A group header is not a screen: the screen shortcuts do nothing there (groups have their own menu)
    if (screenId === undefined) return;

    const action = getListKeyAction(e, isMacPlatform());
    if (action === 'previous' || action === 'next') {
      const next = stepActive(visibleIds, activeId, action === 'next' ? 1 : -1);
      if (next !== null && next !== activeId) {
        apply(selectOnly(next));
        focusRow(next);
      }
    } else if (action === 'delete') {
      // A held key must not delete screen after screen: only the last deletion can be undone
      if (!e.repeat) removeScreens(rowTargets(screenId));
    } else if (action === 'duplicate') {
      duplicateScreens(rowTargets(screenId));
    } else if (action === 'selectAll') {
      selectEverything();
    } else if (action === 'collapse' && multi) {
      apply(selectOnly(activeId));
    } else {
      return;
    }
    e.preventDefault();
  };

  // ---------- Drag reordering ----------

  const clearDrop = () => {
    dropRef.current = null;
    setDrop(null);
  };

  const onDragStart = (e: DragEvent<HTMLUListElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-drag]');
    // A row that is being renamed keeps its text selection instead of starting a drag
    if (!el || isTextInput(document.activeElement)) {
      e.preventDefault();
      return;
    }
    const id = el.dataset.id ?? '';
    const source: DragSource = el.dataset.drag === 'group' ? { kind: 'group', id } : { kind: 'screens', ids: rowTargets(id) };
    dragRef.current = source;
    e.dataTransfer.setData(LIST_DRAG_TYPE, id);
    e.dataTransfer.effectAllowed = 'move';
    const keys = source.kind === 'group' ? [`g:${id}`] : source.ids.map((sid) => `s:${sid}`);
    // After the browser has taken its drag image; changing the dragged row's markup earlier can cancel the drag
    requestAnimationFrame(() => setDragging(new Set(keys)));
  };

  /** The row under the pointer; null when it is over a gap (the previous drop target stays). */
  const hitFromEvent = (e: DragEvent<HTMLUListElement>): DropHit | null => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-hit]');
    const list = listRef.current;
    if (!el || !list?.contains(el)) {
      const last = list?.lastElementChild;
      return last && e.clientY > last.getBoundingClientRect().bottom ? { kind: 'end' } : null;
    }
    if (el.dataset.hit === 'end') return { kind: 'end' };
    const id = el.dataset.id ?? '';
    if (el.dataset.hit === 'group-empty') return { kind: 'group-empty', id };
    const rect = el.getBoundingClientRect();
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    return { kind: el.dataset.hit === 'group' ? 'group' : 'screen', id, ratio };
  };

  const onDragOver = (e: DragEvent<HTMLUListElement>) => {
    const source = dragRef.current;
    if (!source) return;
    e.preventDefault();
    const hit = hitFromEvent(e);
    if (!hit) return;
    const target = resolveDropTarget(layout, source, hit);
    if (!target) {
      e.dataTransfer.dropEffect = 'none';
      if (dropRef.current) clearDrop();
      return;
    }
    e.dataTransfer.dropEffect = 'move';
    const indicator = getDropIndicator(layout, source, target);
    const prev = dropRef.current;
    if (prev && prev.indicator.key === indicator.key && prev.indicator.mode === indicator.mode) return;
    const next = { target, indicator };
    dropRef.current = next;
    setDrop(next);
  };

  const onDragLeave = (e: DragEvent<HTMLUListElement>) => {
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) return;
    clearDrop();
  };

  const onDrop = (e: DragEvent<HTMLUListElement>) => {
    const source = dragRef.current;
    const state = dropRef.current;
    if (!source) return;
    e.preventDefault();
    if (state) {
      if (source.kind === 'screens') moveScreens([...source.ids], state.target);
      else moveGroup(source.id, state.target);
    }
    endDrag();
  };

  const endDrag = () => {
    dragRef.current = null;
    clearDrop();
    setDragging(new Set());
  };

  // ---------- Rows ----------

  const screenMenu = (p: PatternConfig): MenuEntry[] => {
    const targets = rowTargets(p.id);
    const group = findGroupOf(layout, p.id);
    return [
      {
        type: 'item',
        id: 'duplicate',
        label: targets.length > 1 ? `Duplicate ${targets.length} screens` : 'Duplicate',
        icon: <Copy size={16} aria-hidden />,
        shortcut: 'Ctrl+D',
        onSelect: () => duplicateScreens(targets),
      },
      {
        type: 'item',
        id: 'group',
        label: targets.length > 1 ? `Group ${targets.length} screens` : 'Group',
        icon: <FolderPlus size={16} aria-hidden />,
        onSelect: () => groupScreens(targets),
      },
      { type: 'separator', id: 'sep-move' },
      {
        type: 'item',
        id: 'move-up',
        label: 'Move up',
        icon: <ArrowUp size={16} aria-hidden />,
        shortcut: 'Alt+Up',
        disabled: stepScreensMove(targets, p.id, -1) === null,
        onSelect: () => stepScreens(targets, p.id, -1),
      },
      {
        type: 'item',
        id: 'move-down',
        label: 'Move down',
        icon: <ArrowDown size={16} aria-hidden />,
        shortcut: 'Alt+Down',
        disabled: stepScreensMove(targets, p.id, 1) === null,
        onSelect: () => stepScreens(targets, p.id, 1),
      },
      // One item per other group: the keyboard way into a group (dragging is the pointer way)
      ...screenGroups
        .filter((g) => g.id !== group?.id)
        .map(
          (g): MenuEntry => ({
            type: 'item',
            id: `move-to-${g.id}`,
            label: `Move to ${g.name}`,
            icon: <FolderInput size={16} aria-hidden />,
            onSelect: () => {
              moveScreens([...targets], { type: 'group', id: g.id, mode: 'into' });
              focusMoved(p.id, g.id);
            },
          }),
        ),
      ...(group
        ? [
            {
              type: 'item' as const,
              id: 'ungroup',
              label: 'Remove from group',
              icon: <FolderOutput size={16} aria-hidden />,
              onSelect: () => {
                moveScreens([...targets], { type: 'group', id: group.id, mode: 'after' });
                focusMoved(p.id);
              },
            },
          ]
        : []),
      { type: 'separator', id: 'sep' },
      {
        type: 'item',
        id: 'delete',
        label: targets.length > 1 ? `Delete ${targets.length} screens` : 'Delete',
        icon: <Trash2 size={16} aria-hidden />,
        shortcut: 'Del',
        danger: true,
        disabled: !canDelete,
        onSelect: () => removeScreens(targets),
      },
    ];
  };

  const renderScreen = (p: PatternConfig) => {
    const res = getTotalResolution(p);
    const active = p.id === activeId;
    const key = `s:${p.id}`;
    const indicator = drop?.indicator.key === key ? drop.indicator.mode : null;
    return (
      <li
        key={p.id}
        data-screen-id={p.id}
        data-hit="screen"
        data-id={p.id}
        data-drag="screen"
        draggable
        className={`relative ${dragging.has(key) ? 'opacity-50' : ''}`}
      >
        {indicator === 'before' && <DropLine at="before" />}
        <ListRow
          label={p.screenName || 'Untitled'}
          leading={
            <>
              <span onClickCapture={(e) => (checkboxShift.current = e.shiftKey)} className="flex">
                <Checkbox
                  checked={isChecked(p.id)}
                  onChange={() => onScreenCheckbox(p.id)}
                  aria-label={`Select ${p.screenName || 'Untitled'}`}
                />
              </span>
              <ThemeSwatch theme={p.colorTheme} />
            </>
          }
          meta={`${res.width} x ${res.height}`}
          active={active}
          selected={active || isChecked(p.id)}
          onSelect={onScreenClick(p.id)}
          onRename={(screenName) => updatePattern(p.id, { screenName })}
          menuItems={screenMenu(p)}
          menuLabel={`Actions for ${p.screenName || 'Untitled'}`}
        />
        {indicator === 'after' && <DropLine at="after" />}
      </li>
    );
  };

  const renderGroup = (groupId: string) => {
    const group = screenGroups.find((g) => g.id === groupId);
    if (!group) return null;
    const members = group.screenIds.map((id) => byId.get(id)).filter((p): p is PatternConfig => p !== undefined);
    const memberIds = members.map((p) => p.id);
    // Screens inside a collapsed group are out of sight, so the group row cannot select them
    const selectableIds = group.collapsed ? [] : memberIds;
    const checkedCount = selectableIds.filter(isChecked).length;
    const allChecked = selectableIds.length > 0 && checkedCount === selectableIds.length;
    const key = `g:${group.id}`;
    const indicator = drop?.indicator.key === key ? drop.indicator.mode : null;

    return (
      <li key={group.id} className={`relative ${dragging.has(key) ? 'opacity-50' : ''}`}>
        {indicator === 'before' && <DropLine at="before" />}
        <div
          data-hit="group"
          data-id={group.id}
          data-group-id={group.id}
          data-drag="group"
          draggable
          className={`rounded-control ${indicator === 'into' ? 'outline-2 -outline-offset-2 outline-accent' : ''}`}
        >
          <ListRow
            label={group.name}
            leading={
              <>
                <Checkbox
                  checked={allChecked}
                  indeterminate={checkedCount > 0 && !allChecked}
                  disabled={selectableIds.length === 0}
                  onChange={() => {
                    const change = toggleMany(allIds, selectedIds, activeId, selectableIds);
                    if (change) apply(change);
                  }}
                  aria-label={`Select all screens of ${group.name}`}
                />
                <IconButton
                  label={`Expand or collapse ${group.name}`}
                  icon={
                    <ChevronDown
                      size={16}
                      aria-hidden
                      className={`transition-transform duration-(--dur-2) ${group.collapsed ? '-rotate-90' : ''}`}
                    />
                  }
                  aria-expanded={!group.collapsed}
                  onClick={() => onToggleGroup(group.id, memberIds, group.collapsed)}
                />
              </>
            }
            meta={memberIds.length}
            selected={allChecked}
            onSelect={onGroupClick(selectableIds)}
            onRename={(name) => renameGroup(group.id, name)}
            renameOnMount={newGroupId === group.id}
            menuItems={[
              {
                type: 'item',
                id: 'move-up',
                label: 'Move up',
                icon: <ArrowUp size={16} aria-hidden />,
                shortcut: 'Alt+Up',
                disabled: getStepMove(layout, { kind: 'group', id: group.id }, -1) === null,
                onSelect: () => stepGroup(group.id, -1),
              },
              {
                type: 'item',
                id: 'move-down',
                label: 'Move down',
                icon: <ArrowDown size={16} aria-hidden />,
                shortcut: 'Alt+Down',
                disabled: getStepMove(layout, { kind: 'group', id: group.id }, 1) === null,
                onSelect: () => stepGroup(group.id, 1),
              },
              { type: 'separator', id: 'sep-ungroup' },
              {
                type: 'item',
                id: 'ungroup',
                label: `Ungroup ${group.name}`,
                icon: <Ungroup size={16} aria-hidden />,
                onSelect: () => ungroup(group.id),
              },
            ]}
            menuLabel={`Actions for ${group.name}`}
          />
        </div>
        {!group.collapsed && (
          <ul aria-label={`Screens in ${group.name}`} className="mt-0.5 ml-4 flex flex-col gap-0.5 border-l border-line pl-1">
            {members.length > 0 ? (
              members.map(renderScreen)
            ) : (
              <li
                data-hit="group-empty"
                data-id={group.id}
                className="flex min-h-row items-center justify-center rounded-control border border-dashed border-line text-caption text-fg-subtle"
              >
                Drop screens here
              </li>
            )}
          </ul>
        )}
        {indicator === 'after' && <DropLine at="after" />}
      </li>
    );
  };

  const lastEntry = screenOrder[screenOrder.length - 1];
  const trailingOpenGroup = lastEntry?.type === 'group' && screenGroups.some((g) => g.id === lastEntry.id && !g.collapsed);

  return (
    <>
      <ListSection
        title="Screens"
        count={patterns.length}
        actions={
          <>
            {/* Icon buttons: text labels did not fit next to the count pill in the 340 px sidebar */}
            <IconButton label="New group" icon={<FolderPlus size={16} aria-hidden />} onClick={() => groupScreens(selectedIds)} />
            <IconButton label="New screen" icon={<Plus size={16} aria-hidden />} onClick={addPattern} />
          </>
        }
        selectAll={{
          checked: selectAllState === 'all',
          indeterminate: selectAllState === 'some',
          onChange: onSelectAll,
          label: 'Select all screens',
        }}
        listProps={{
          ref: listRef,
          'aria-label': 'Screens list',
          onKeyDown,
          onDragStart,
          onDragOver,
          onDragLeave,
          onDrop,
          onDragEnd: endDrag,
          onScroll,
        }}
      >
        {screenOrder.map((entry) => {
          if (entry.type === 'group') return renderGroup(entry.id);
          const p = byId.get(entry.id);
          return p ? renderScreen(p) : null;
        })}
        {visibleIds.length === 0 && (
          <li className="flex min-h-row items-center justify-center rounded-control border border-dashed border-line px-2 text-center text-caption text-fg-subtle">
            The remaining screens are in collapsed groups. Expand a group to see them.
          </li>
        )}
        {/*
          Room below an open trailing group, so a drop after the group (not inside it) is reachable. The strip is
          always there, so starting a drag never changes the height of the list or moves what is below it.
        */}
        {trailingOpenGroup && <li aria-hidden data-hit="end" className="h-6 shrink-0" />}
      </ListSection>
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </>
  );
}
