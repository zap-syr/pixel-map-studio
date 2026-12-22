import { useEffect, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { useListScroll } from '../../hooks/useListScroll';
import { useSurfaceSelection } from '../../hooks/useSurfaceSelection';
import { isTextEntry } from '../../lib/domFocus';
import { getListKeyAction, isRowTarget } from '../../lib/listKeys';
import { revealInList } from '../../lib/listScroll';
import { getSurfaceMetrics } from '../../lib/projection';
import {
  getDeletionIds,
  getRowTargets,
  getSelectAllState,
  selectAll,
  selectOnly,
  selectRange,
  stepActive,
  toggleSelection,
} from '../../lib/screenSelection';
import { getColorChoice } from '../../lib/surfaceFields';
import { useSurfaces } from '../../store/useSurfaces';
import { useSurfacesUi } from '../../store/useSurfacesUi';
import type { SurfaceConfig } from '../../types/surface';
import ListSection from '../ListSection';
import ThemeSwatch from '../ThemeSwatch';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import ListRow from '../ui/ListRow';
import type { MenuEntry } from '../ui/Menu';
import { isMacPlatform } from '../ui/textHelpers';

interface SurfaceListProps {
  /** An export is running: the export button waits. */
  exporting: boolean;
  /** Exports the given surfaces as separate PNG files. */
  onExport: (surfaces: SurfaceConfig[]) => void;
}

/** Surfaces section: list with checkboxes, inline rename, "..." menu (also on right click) and batch export. */
export default function SurfaceList({ exporting, onExport }: SurfaceListProps) {
  const { surfaces, addSurface, duplicateSurfaces, removeSurfaces, updateSurface } = useSurfaces();
  const { allIds, selectedIds, anchorId, activeId, apply } = useSurfaceSelection();
  const { getListScroll, setListScroll } = useSurfacesUi();
  const listRef = useRef<HTMLUListElement | null>(null);
  const checkboxShift = useRef(false);

  const onScroll = useListScroll({
    listRef,
    getScroll: getListScroll,
    setScroll: setListScroll,
    activeId,
    rowAttribute: 'data-surface-id',
  });

  // The newest active surface for callbacks that run after the next render (focus after a delete)
  const latestActive = useRef(activeId);
  useEffect(() => {
    latestActive.current = activeId;
  }, [activeId]);

  const multi = selectedIds.length >= 2;
  const isChecked = (id: string) => multi && selectedIds.includes(id);
  const selectAllState = getSelectAllState(surfaces.length, selectedIds.length);
  const canDelete = surfaces.length > 1;

  const focusRow = (id: () => string) => {
    requestAnimationFrame(() => {
      const list = listRef.current;
      const row = list?.querySelector<HTMLElement>(`[data-surface-id="${id()}"] [data-row-main]`);
      row?.focus();
      if (list && row) revealInList(list, row);
    });
  };

  const rowTargets = (id: string) => getRowTargets(selectedIds, id);

  const remove = (ids: readonly string[]) => {
    removeSurfaces(getDeletionIds(allIds, ids, activeId), { selected: selectedIds, anchorId });
    focusRow(() => latestActive.current);
  };

  /** The copies become the selection and the copy of the active surface the active one. */
  const duplicate = (ids: readonly string[]) => {
    const copies = duplicateSurfaces(ids);
    const next = copies[ids.indexOf(activeId)] ?? copies[0];
    if (next === undefined) return;
    apply({ selected: copies, activeId: next, anchorId: next });
    focusRow(() => next);
  };

  const onClick = (id: string) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.shiftKey) apply(selectRange(allIds, allIds, selectedIds, anchorId, activeId, id, e.ctrlKey || e.metaKey));
    else if (e.ctrlKey || e.metaKey) apply(toggleSelection(allIds, selectedIds, activeId, id));
    else apply(selectOnly(id));
  };

  const onCheckbox = (id: string) => {
    if (checkboxShift.current) apply(selectRange(allIds, allIds, selectedIds, anchorId, activeId, id, true));
    else apply(toggleSelection(allIds, selectedIds, activeId, id));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const target = e.target as HTMLElement;
    // Portals (menus) bubble through React; only keys pressed on a row of the list are ours
    if (!e.currentTarget.contains(target) || e.defaultPrevented || isTextEntry(target) || !isRowTarget(target)) return;
    const id = target.closest<HTMLElement>('[data-surface-id]')?.dataset.surfaceId;
    if (id === undefined) return;

    const action = getListKeyAction(e, isMacPlatform());
    if (action === 'previous' || action === 'next') {
      const next = stepActive(allIds, activeId, action === 'next' ? 1 : -1);
      if (next !== null && next !== activeId) {
        apply(selectOnly(next));
        focusRow(() => next);
      }
    } else if (action === 'delete') {
      // A held key must not delete surface after surface: only the last deletion can be undone
      if (!e.repeat) remove(rowTargets(id));
    } else if (action === 'duplicate') {
      duplicate(rowTargets(id));
    } else if (action === 'selectAll') {
      apply(selectAll(allIds, activeId));
    } else if (action === 'collapse' && multi) {
      apply(selectOnly(activeId));
    } else {
      return;
    }
    e.preventDefault();
  };

  // Right click opens the menu of the row
  const onContextMenu = (e: MouseEvent<HTMLUListElement>) => {
    const target = e.target as HTMLElement;
    const trigger = target.closest('[data-surface-id]')?.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
    // The rename field keeps the menu of the browser (copy, paste)
    if (!trigger || isTextEntry(target)) return;
    e.preventDefault();
    if (trigger.getAttribute('aria-expanded') !== 'true') trigger.click();
  };

  const menu = (s: SurfaceConfig): MenuEntry[] => {
    const targets = rowTargets(s.id);
    const many = targets.length > 1 ? ` ${targets.length} surfaces` : '';
    return [
      {
        type: 'item',
        id: 'duplicate',
        label: `Duplicate${many}`,
        icon: <Copy size={16} aria-hidden />,
        shortcut: 'Ctrl+D',
        onSelect: () => duplicate(targets),
      },
      { type: 'separator', id: 'sep' },
      {
        type: 'item',
        id: 'delete',
        label: `Delete${many}`,
        icon: <Trash2 size={16} aria-hidden />,
        shortcut: 'Del',
        danger: true,
        disabled: !canDelete,
        onSelect: () => remove(targets),
      },
    ];
  };

  return (
    <ListSection
      title="Surfaces"
      count={surfaces.length}
      actions={<IconButton label="New surface" icon={<Plus size={16} aria-hidden />} onClick={addSurface} />}
      selectAll={{
        checked: selectAllState === 'all',
        indeterminate: selectAllState === 'some',
        onChange: () => apply(selectAllState === 'all' ? selectOnly(activeId) : selectAll(allIds, activeId)),
        label: 'Select all surfaces',
      }}
      exportButton={{
        label: multi ? `Export selected (${selectedIds.length})` : `Export all (${surfaces.length})`,
        widestLabel: `Export selected (${surfaces.length})`,
        loading: exporting,
        onClick: () => onExport(multi ? surfaces.filter((s) => selectedIds.includes(s.id)) : surfaces),
      }}
      listProps={{ ref: listRef, 'aria-label': 'Surfaces list', onKeyDown, onContextMenu, onScroll }}
    >
      {surfaces.map((s) => {
        const { width, height } = getSurfaceMetrics(s);
        const active = s.id === activeId;
        return (
          <li key={s.id} data-surface-id={s.id}>
            <ListRow
              label={s.name || 'Untitled'}
              leading={
                <>
                  <span onClickCapture={(e) => (checkboxShift.current = e.shiftKey)} className="flex">
                    <Checkbox
                      checked={isChecked(s.id)}
                      onChange={() => onCheckbox(s.id)}
                      aria-label={`Select ${s.name || 'Untitled'}`}
                    />
                  </span>
                  <ThemeSwatch theme={getColorChoice(s)} />
                </>
              }
              meta={`${width} x ${height}`}
              active={active}
              selected={active || isChecked(s.id)}
              onSelect={onClick(s.id)}
              onRename={(name) => updateSurface(s.id, { name })}
              menuItems={menu(s)}
              menuLabel={`Actions for ${s.name || 'Untitled'}`}
            />
          </li>
        );
      })}
    </ListSection>
  );
}
