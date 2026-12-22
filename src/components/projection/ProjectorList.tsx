import { useRef, type KeyboardEvent, type MouseEvent } from 'react';
import { ChevronDown, Download, Plus, SlidersHorizontal } from 'lucide-react';
import { useListScroll } from '../../hooks/useListScroll';
import { useSelectProjector } from '../../hooks/useSelectProjector';
import { toggleId } from '../../lib/checkedIds';
import { isTextEntry } from '../../lib/domFocus';
import type { ProjectorTarget } from '../../lib/exportProjection';
import { getListKeyAction, isRowTarget } from '../../lib/listKeys';
import { revealInList } from '../../lib/listScroll';
import { formatCount } from '../../lib/names';
import { renameProjector } from '../../lib/projection';
import { getProjectorKey, getSelectedProjector } from '../../lib/projectorKeys';
import { getProjectorBatch, getProjectorGroups, type ProjectorGroup, type ProjectorRow } from '../../lib/projectorList';
import { useProjectorsUi } from '../../store/useProjectorsUi';
import { useSurfaces } from '../../store/useSurfaces';
import ListSection from '../ListSection';
import ThemeSwatch from '../ThemeSwatch';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import ListRow from '../ui/ListRow';
import { openRowMenu } from '../ui/openRowMenu';
import { isMacPlatform } from '../ui/textHelpers';

const ROW_SELECTOR = '[data-projector-key], [data-surface-id]';

interface ProjectorListProps {
  /** An export is running: the export button waits. */
  exporting: boolean;
  onExportMany: (targets: ProjectorTarget[]) => void;
  onExportOne: (target: ProjectorTarget) => void;
  /** Opens a surface in the Surfaces view. */
  onEditSurface: (surfaceId: string) => void;
}

/** Projectors section: the outputs of every split surface under its name, with checkboxes and batch export. */
export default function ProjectorList({ exporting, onExportMany, onExportOne, onEditSurface }: ProjectorListProps) {
  const { surfaces, activeSurface, updateSurface } = useSurfaces();
  const { chosen, checked, setChecked, closedGroups, toggleGroup, getListScroll, setListScroll } = useProjectorsUi();
  const select = useSelectProjector();
  const listRef = useRef<HTMLUListElement | null>(null);

  const groups = getProjectorGroups(surfaces);
  const allKeys = groups.flatMap((g) => g.rows.map((r) => r.key));
  const total = allKeys.length;
  const activeKey =
    activeSurface.mode === 'projectors'
      ? getProjectorKey(activeSurface.id, getSelectedProjector(activeSurface, chosen))
      : '';

  const onScroll = useListScroll({
    listRef,
    getScroll: getListScroll,
    setScroll: setListScroll,
    activeId: activeKey,
    rowAttribute: 'data-projector-key',
  });

  const checkAll = () => setChecked(new Set(allKeys));

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    const list = e.currentTarget;
    const target = e.target as HTMLElement;
    // Portals (menus) bubble through React; only keys pressed on a row of the list are ours
    if (!list.contains(target) || e.defaultPrevented || isTextEntry(target) || !isRowTarget(target)) return;
    const action = getListKeyAction(e, isMacPlatform());
    if (action === 'previous' || action === 'next') {
      const rows = [...list.querySelectorAll<HTMLElement>('[data-row-main]')];
      const current = target.closest(ROW_SELECTOR)?.querySelector<HTMLElement>('[data-row-main]');
      const next = current ? rows[rows.indexOf(current) + (action === 'next' ? 1 : -1)] : undefined;
      if (next) {
        next.focus();
        revealInList(list, next);
        // A surface header only takes the focus; a projector also becomes the shown one
        const key = next.closest<HTMLElement>('[data-projector-key]')?.dataset.projectorKey;
        const group = groups.find((g) => g.rows.some((r) => r.key === key));
        const row = group?.rows.find((r) => r.key === key);
        if (group && row) select(group.surface.id, row.index);
      }
    } else if (action === 'selectAll') {
      checkAll();
    } else {
      return;
    }
    e.preventDefault();
  };

  const onContextMenu = (e: MouseEvent<HTMLUListElement>) => openRowMenu(e, ROW_SELECTOR);

  const renderProjector = ({ surface }: ProjectorGroup, row: ProjectorRow) => {
    const active = row.key === activeKey;
    const ticked = checked.has(row.key);
    return (
      <li key={row.key} data-projector-key={row.key}>
        <ListRow
          label={row.name}
          leading={
            <>
              <Checkbox
                checked={ticked}
                onChange={() => setChecked(toggleId(checked, row.key))}
                aria-label={`Select ${row.name} of ${surface.name || 'Untitled'}`}
              />
              <ThemeSwatch theme={row.color} />
            </>
          }
          meta={row.position}
          active={active}
          selected={active || ticked}
          onSelect={() => select(surface.id, row.index)}
          onRename={(name) =>
            updateSurface(surface.id, { projectorNames: renameProjector(surface.projectorNames, row.index, name) })
          }
          renameToBlank
          menuItems={[
            { type: 'separator', id: 'sep' },
            {
              type: 'item',
              id: 'export',
              label: 'Export PNG',
              icon: <Download size={16} aria-hidden />,
              disabled: exporting,
              onSelect: () => onExportOne({ surface, index: row.index }),
            },
          ]}
          menuLabel={`Actions for ${row.name}`}
        />
      </li>
    );
  };

  const renderGroup = (group: ProjectorGroup) => {
    const { surface, rows } = group;
    const name = surface.name || 'Untitled';
    const count = rows.filter((r) => checked.has(r.key)).length;
    const all = count === rows.length;
    const closed = closedGroups.has(surface.id);
    const toggleChecks = () => {
      const next = new Set(checked);
      for (const { key } of rows) {
        if (all) next.delete(key);
        else next.add(key);
      }
      setChecked(next);
    };
    return (
      <li key={surface.id}>
        <div data-surface-id={surface.id}>
          <ListRow
            label={name}
            leading={
              <>
                <Checkbox
                  checked={all}
                  indeterminate={count > 0 && !all}
                  onChange={toggleChecks}
                  aria-label={`Select all projectors of ${name}`}
                />
                <IconButton
                  label={`Expand or collapse ${name}`}
                  icon={
                    <ChevronDown
                      size={16}
                      aria-hidden
                      className={`transition-transform duration-(--dur-2) ${closed ? '-rotate-90' : ''}`}
                    />
                  }
                  aria-expanded={!closed}
                  onClick={() => toggleGroup(surface.id)}
                />
              </>
            }
            meta={rows.length}
            selected={all}
            onSelect={() => select(surface.id)}
            onRename={(next) => updateSurface(surface.id, { name: next })}
            menuItems={[
              {
                type: 'item',
                id: 'edit',
                label: 'Edit surface',
                icon: <SlidersHorizontal size={16} aria-hidden />,
                onSelect: () => onEditSurface(surface.id),
              },
              { type: 'separator', id: 'sep' },
              {
                type: 'item',
                id: 'export',
                label: `Export ${formatCount(rows.length, 'PNG')}`,
                icon: <Download size={16} aria-hidden />,
                disabled: exporting,
                onSelect: () => onExportMany(rows.map((r) => ({ surface, index: r.index }))),
              },
            ]}
            menuLabel={`Actions for ${name}`}
          />
        </div>
        {!closed && (
          <ul aria-label={`Projectors of ${name}`} className="mt-0.5 ml-4 flex flex-col gap-0.5 border-l border-line pl-1">
            {rows.map((row) => renderProjector(group, row))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ListSection
      title="Projectors"
      count={total}
      actions={
        // Hidden, not removed: projectors come with the grid of their surface, and the header keeps its size
        <IconButton label="New surface" icon={<Plus size={16} aria-hidden />} className="invisible" />
      }
      selectAll={{
        checked: total > 0 && checked.size === total,
        indeterminate: checked.size > 0 && checked.size < total,
        disabled: total === 0,
        onChange: () => (checked.size === total ? setChecked(new Set()) : checkAll()),
        label: 'Select all projectors',
      }}
      exportButton={{
        label: checked.size > 0 ? `Export selected (${checked.size})` : `Export all (${total})`,
        widestLabel: `Export selected (${total})`,
        loading: exporting,
        disabled: total === 0,
        onClick: () => onExportMany(getProjectorBatch(surfaces, checked)),
      }}
      listProps={{ ref: listRef, 'aria-label': 'Projectors list', onKeyDown, onContextMenu, onScroll }}
    >
      {groups.map(renderGroup)}
      {groups.length === 0 && (
        <li className="flex min-h-row items-center justify-center rounded-control border border-dashed border-line px-2 text-center text-caption text-fg-subtle">
          No surface is split between projectors yet.
        </li>
      )}
    </ListSection>
  );
}
