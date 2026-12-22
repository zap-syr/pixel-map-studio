import { Trash2 } from 'lucide-react';
import { useCanvasLayout } from '../../hooks/useCanvasLayout';
import { getMoveForOffset } from '../../lib/canvasCalc';
import { useCanvases } from '../../store/useCanvases';
import { usePatterns } from '../../store/usePatterns';
import NumberField from '../NumberField';
import Button from '../ui/Button';
import SectionHeader from './SectionHeader';

/**
 * Selection section: what is selected, its Position (top-left, relative to the top-left of the canvas bounds)
 * and "Remove from canvas". With several screens the position is that of the whole selection and editing it
 * moves the group. Always rendered (fields disabled when nothing is selected), so the sidebar never jumps.
 */
export default function SelectionSection() {
  const { patterns } = usePatterns();
  const { moveItems, removeItems } = useCanvases();
  const { bounds, selectedEntries, selectionRect } = useCanvasLayout();

  const first = selectedEntries[0];
  const hasSelection = selectedEntries.length > 0 && selectionRect !== null && bounds !== null;
  const title =
    selectedEntries.length === 1 && first
      ? patterns.find((p) => p.id === first.item.patternId)?.screenName || 'Untitled'
      : `${selectedEntries.length} screens`;

  const offsetX = selectionRect && bounds ? selectionRect.x - bounds.minX : 0;
  const offsetY = selectionRect && bounds ? selectionRect.y - bounds.minY : 0;

  /** Moves the selection so that its top-left gets the requested offset (relative to the canvas bounds). */
  const setOffset = (x: number, y: number) => {
    if (!selectionRect || !bounds) return;
    const { dx, dy } = getMoveForOffset(bounds, selectionRect, x, y);
    moveItems(
      selectedEntries.map((r) => r.item.id),
      dx,
      dy,
    );
  };

  return (
    <section aria-label="Selection" className="flex shrink-0 flex-col gap-field border-t border-line px-pad py-pad">
      <SectionHeader title="Selection" />

      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className={`truncate text-body font-medium ${hasSelection ? 'text-fg' : 'text-fg-muted'}`} title={hasSelection ? title : undefined}>
            {hasSelection ? title : 'Nothing selected'}
          </p>
          <p className="truncate text-caption text-fg-subtle tabular">
            {selectionRect ? `${selectionRect.width} x ${selectionRect.height} px` : 'Click a screen'}
          </p>
        </div>
        <Button
          size="sm"
          icon={<Trash2 size={16} aria-hidden />}
          disabled={!hasSelection}
          onClick={() => removeItems(selectedEntries.map((r) => r.item.id))}
        >
          Remove from canvas
        </Button>
      </div>

      <fieldset disabled={!hasSelection} className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 p-0 text-caption font-medium text-fg-muted">Position (top-left)</legend>
        <div className="grid grid-cols-2 gap-field">
          <NumberField label="X" suffix="px" min={null} value={offsetX} onChange={(x) => setOffset(x, offsetY)} />
          <NumberField label="Y" suffix="px" min={null} value={offsetY} onChange={(y) => setOffset(offsetX, y)} />
        </div>
      </fieldset>
    </section>
  );
}
