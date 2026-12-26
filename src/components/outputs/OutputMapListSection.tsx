import { useEffect, useRef } from 'react';
import { Copy, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { useEditTarget } from '../../hooks/useEditTarget';
import { getMapAnalysis } from '../../hooks/useMapAnalysis';
import { revealInList } from '../../lib/listScroll';
import { formatCount } from '../../lib/names';
import { MAP_LIMIT_MESSAGE, MAX_OUTPUT_MAPS } from '../../lib/outputMap/formats';
import { useOutputs } from '../../store/useOutputs';
import { useOutputsUi } from '../../store/useOutputsUi';
import { usePatterns } from '../../store/usePatterns';
import ListSection from '../ListSection';
import { handleRowDelete } from '../rowDelete';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import ListRow from '../ui/ListRow';

/** Output maps section: list with checkboxes, inline rename and "..." menu; every map may be deleted. */
export default function OutputMapListSection() {
  const { patterns } = usePatterns();
  const { maps, activeMap, addMap, duplicateMap, removeMap, renameMap, selectMap, selectAll } = useOutputs();
  const { checkedIds, toggleChecked, toggleAllChecked, getMapListScroll, setMapListScroll } = useOutputsUi();
  const listRef = useRef<HTMLUListElement | null>(null);
  const knownIds = useRef(new Set(maps.map((m) => m.id)));
  const activeId = activeMap?.id ?? '';

  // The list was scrolled before a view switch: put it back where it was
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = getMapListScroll();
  }, [getMapListScroll]);

  // A new or duplicated map becomes active and may be below the fold
  useEffect(() => {
    const isNew = !knownIds.current.has(activeId);
    knownIds.current = new Set(maps.map((m) => m.id));
    const list = listRef.current;
    if (isNew && list) revealInList(list, list.querySelector(`[data-output-map-id="${activeId}"]`));
  }, [maps, activeId]);

  const checked = maps.filter((m) => checkedIds.has(m.id));
  const allChecked = maps.length > 0 && checked.length === maps.length;
  const full = maps.length >= MAX_OUTPUT_MAPS;

  // With a row of the list focused, Duplicate and Delete of the Edit menu act on its map
  useEditTarget((focus) => {
    const row = focus && listRef.current?.contains(focus) ? focus.closest<HTMLElement>('[data-output-map-id]') : null;
    const id = row?.dataset.outputMapId;
    if (id === undefined) return null;
    return {
      duplicate: full ? undefined : () => duplicateMap(id),
      delete: () => removeMap(id, checkedIds.has(id)),
      selectAll,
    };
  }, 'row');

  return (
    // Half a section gap below, as in the other sidebars: the divider does not move on a view switch
    <div className="pr-pad-gutter shrink-0 pt-pad pb-[calc(var(--space-section)/2)] pl-pad">
      <ListSection
        title="Output maps"
        count={maps.length}
        actions={
          <IconButton
            label={full ? MAP_LIMIT_MESSAGE : 'New output map'}
            icon={<Plus size={16} aria-hidden />}
            disabled={full}
            onClick={addMap}
          />
        }
        selectAll={{
          checked: allChecked,
          indeterminate: !allChecked && checked.length > 0,
          disabled: maps.length === 0,
          onChange: toggleAllChecked,
          label: 'Select all output maps',
        }}
        listProps={{
          ref: listRef,
          onKeyDown: (e) => handleRowDelete(e, 'data-output-map-id', (id) => removeMap(id, checkedIds.has(id))),
          'aria-label': 'Output maps list',
          onScroll: (e) => setMapListScroll(e.currentTarget.scrollTop),
        }}
      >
        {maps.length === 0 && <li className="px-2 pt-2 text-caption text-fg-muted">No output maps yet.</li>}
        {maps.map((m) => {
          const name = m.name || 'Untitled';
          const errors = getMapAnalysis(m, patterns).counts.error;
          const outputs = m.outputs.length === 0 ? 'no outputs' : formatCount(m.outputs.length, 'output');
          return (
            <li key={m.id} data-output-map-id={m.id}>
              <ListRow
                label={name}
                active={m.id === activeId}
                meta={
                  errors > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-danger">
                      <TriangleAlert size={14} aria-hidden />
                      <span className="sr-only">{formatCount(errors, 'error')}, </span>
                      {outputs}
                    </span>
                  ) : (
                    outputs
                  )
                }
                leading={
                  <Checkbox
                    checked={checkedIds.has(m.id)}
                    onChange={() => toggleChecked(m.id)}
                    aria-label={`Select ${name} for export`}
                    className="shrink-0"
                  />
                }
                onSelect={() => selectMap(m.id)}
                onRename={(next) => renameMap(m.id, next)}
                menuLabel={`Actions for output map ${name}`}
                menuItems={[
                  {
                    type: 'item',
                    id: 'duplicate',
                    label: full ? `Duplicate (${MAX_OUTPUT_MAPS} maps is the limit)` : 'Duplicate',
                    disabled: full,
                    icon: <Copy size={16} aria-hidden />,
                    onSelect: () => duplicateMap(m.id),
                  },
                  {
                    type: 'item',
                    id: 'delete',
                    label: 'Delete',
                    icon: <Trash2 size={16} aria-hidden />,
                    danger: true,
                    onSelect: () => removeMap(m.id, checkedIds.has(m.id)),
                  },
                ]}
              />
            </li>
          );
        })}
      </ListSection>
    </div>
  );
}
