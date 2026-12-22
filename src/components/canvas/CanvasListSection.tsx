import { useEffect, useRef } from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { formatScreenCount } from '../../lib/canvasLibrary';
import { getScrollIntoList } from '../../lib/listScroll';
import { useCanvases } from '../../store/useCanvases';
import type { CanvasProject } from '../../types/canvas';
import ListSection from '../ListSection';
import Checkbox from '../ui/Checkbox';
import IconButton from '../ui/IconButton';
import ListRow from '../ui/ListRow';

interface CanvasListSectionProps {
  /** Ids of canvases checked for batch export (UI state). */
  checkedIds: ReadonlySet<string>;
  onToggleChecked: (id: string) => void;
  onToggleAllChecked: () => void;
  /** Starts the batch export of the given canvases. */
  onExport: (canvases: CanvasProject[]) => void;
  exporting: boolean;
  /** Progress text of a running batch ("Saving 2 / 3..."); replaces the button label. */
  progress: string | null;
}

/** Canvases section: list with checkboxes, inline rename, "..." menu and the batch export. */
export default function CanvasListSection({
  checkedIds,
  onToggleChecked,
  onToggleAllChecked,
  onExport,
  exporting,
  progress,
}: CanvasListSectionProps) {
  const { canvases, activeCanvas, addCanvas, duplicateCanvas, removeCanvas, renameCanvas, selectCanvas } = useCanvases();
  const listRef = useRef<HTMLUListElement | null>(null);
  const knownIds = useRef(new Set(canvases.map((c) => c.id)));

  // A new or duplicated canvas becomes active and may be below the fold. Only the list is scrolled
  // (scrollIntoView would move the sidebar too), and a click on an existing row never scrolls.
  useEffect(() => {
    const isNew = !knownIds.current.has(activeCanvas.id);
    knownIds.current = new Set(canvases.map((c) => c.id));
    const list = listRef.current;
    const row = list?.querySelector(`[data-canvas-id="${activeCanvas.id}"]`);
    if (!isNew || !list || !row) return;
    list.scrollTop += getScrollIntoList(list.getBoundingClientRect(), row.getBoundingClientRect());
  }, [canvases, activeCanvas.id]);

  const checked = canvases.filter((c) => checkedIds.has(c.id));
  const allChecked = canvases.length > 0 && checked.length === canvases.length;
  const canDelete = canvases.length > 1;

  const exportLabel = checked.length > 0 ? `Export selected (${checked.length})` : `Export all (${canvases.length})`;

  return (
    <div className="pr-pad-gutter shrink-0 py-pad pl-pad">
      <ListSection
        title="Canvases"
        count={canvases.length}
        actions={<IconButton label="New canvas" icon={<Plus size={16} aria-hidden />} onClick={addCanvas} />}
        selectAll={{
          checked: allChecked,
          indeterminate: !allChecked && checked.length > 0,
          onChange: onToggleAllChecked,
          label: 'Select all canvases',
        }}
        exportButton={{
          label: progress ?? exportLabel,
          widestLabel: `Export selected (${canvases.length})`,
          disabled: exporting || canvases.length === 0,
          onClick: () => onExport(checked.length > 0 ? checked : canvases),
        }}
        listProps={{ ref: listRef, 'aria-label': 'Canvases list' }}
      >
        {canvases.map((c) => (
          <li key={c.id} data-canvas-id={c.id}>
            <ListRow
              label={c.name || 'Untitled'}
              active={c.id === activeCanvas.id}
              meta={formatScreenCount(c.items.length)}
              leading={
                <Checkbox
                  checked={checkedIds.has(c.id)}
                  onChange={() => onToggleChecked(c.id)}
                  aria-label={`Select ${c.name || 'Untitled'} for export`}
                  className="shrink-0"
                />
              }
              onSelect={() => selectCanvas(c.id)}
              onRename={(name) => renameCanvas(c.id, name)}
              menuLabel={`Actions for canvas ${c.name || 'Untitled'}`}
              menuItems={[
                {
                  type: 'item',
                  id: 'duplicate',
                  label: 'Duplicate',
                  icon: <Copy size={16} aria-hidden />,
                  onSelect: () => duplicateCanvas(c.id),
                },
                {
                  type: 'item',
                  id: 'delete',
                  label: canDelete ? 'Delete' : 'Delete (last canvas)',
                  icon: <Trash2 size={16} aria-hidden />,
                  danger: true,
                  disabled: !canDelete,
                  onSelect: () => removeCanvas(c.id),
                },
              ]}
            />
          </li>
        ))}
      </ListSection>
    </div>
  );
}
