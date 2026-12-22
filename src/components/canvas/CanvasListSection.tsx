import { Copy, Plus, Trash2 } from 'lucide-react';
import { formatScreenCount } from '../../lib/canvasLibrary';
import { useCanvases } from '../../store/useCanvases';
import type { CanvasProject } from '../../types/canvas';
import Button from '../ui/Button';
import Checkbox from '../ui/Checkbox';
import ListRow from '../ui/ListRow';
import SectionHeader from './SectionHeader';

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

  const checked = canvases.filter((c) => checkedIds.has(c.id));
  const allChecked = canvases.length > 0 && checked.length === canvases.length;
  const canDelete = canvases.length > 1;

  const exportLabel = checked.length > 0 ? `Export selected (${checked.length})` : `Export all (${canvases.length})`;
  // The longest possible label reserves the width, so the button never changes size
  const widestLabel = `Export selected (${canvases.length})`;

  return (
    <section aria-label="Canvases" className="flex shrink-0 flex-col gap-1 px-pad py-pad">
      <SectionHeader title="Canvases" count={canvases.length}>
        <Button variant="ghost" size="sm" icon={<Plus size={16} aria-hidden />} onClick={addCanvas}>
          New canvas
        </Button>
      </SectionHeader>

      {/* pl-3 puts the Select all box exactly above the row checkboxes (row padding 8 px + 4 px hit area) */}
      <div className="-mx-2 flex items-center justify-between gap-2 pr-1 pl-3">
        <Checkbox checked={allChecked} indeterminate={!allChecked && checked.length > 0} onChange={onToggleAllChecked}>
          Select all
        </Checkbox>
        <Button
          variant="ghost"
          size="sm"
          disabled={exporting || canvases.length === 0}
          onClick={() => onExport(checked.length > 0 ? checked : canvases)}
          className="text-accent! hover:text-accent! disabled:text-fg-disabled!"
        >
          <span className="inline-grid">
            <span aria-hidden className="invisible col-start-1 row-start-1">
              {widestLabel}
            </span>
            <span className="col-start-1 row-start-1 text-center">{progress ?? exportLabel}</span>
          </span>
        </Button>
      </div>

      <ul className="-mx-2 flex max-h-44 flex-col overflow-y-auto">
        {canvases.map((c) => {
          const count = c.items.length;
          return (
            <li key={c.id}>
              <ListRow
                label={c.name || 'Untitled'}
                active={c.id === activeCanvas.id}
                meta={formatScreenCount(count)}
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
          );
        })}
      </ul>
    </section>
  );
}
