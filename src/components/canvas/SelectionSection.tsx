import { useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useCanvasLayout } from '../../hooks/useCanvasLayout';
import { getMoveForPosition, getPositionOffset } from '../../lib/canvasCalc';
import { useCanvases } from '../../store/useCanvases';
import { usePatterns } from '../../store/usePatterns';
import Button from '../ui/Button';
import PositionField from './PositionField';
import SectionHeader from './SectionHeader';

/**
 * Selection section: what is selected, its Position (top-left, measured from the top-left of the canvas, as in
 * the `TL:x,y` label) and "Remove from canvas". With several screens the position is that of the whole selection
 * and editing it moves the group. The target is solved against the screens that are not selected, because the
 * canvas bounds move with the selection. Always rendered (fields disabled when there is nothing to edit), so the
 * sidebar never jumps.
 */
export default function SelectionSection() {
  const { patterns } = usePatterns();
  const { moveItems, removeItems } = useCanvases();
  const { itemRects, selectedSet, selectedEntries, selectionRect } = useCanvasLayout();
  // Negative input was clamped: the hint is emphasized until the selection changes
  const [clampedFor, setClampedFor] = useState<string | null>(null);

  const first = selectedEntries[0];
  const hasSelection = selectedEntries.length > 0 && selectionRect !== null;
  const title =
    selectedEntries.length === 1 && first
      ? patterns.find((p) => p.id === first.item.patternId)?.screenName || 'Untitled'
      : `${selectedEntries.length} screens`;

  const others = useMemo(
    () => itemRects.filter((r) => !selectedSet.has(r.item.id)).map((r) => r.rect),
    [itemRects, selectedSet],
  );
  // With every screen selected (or only one on the canvas) the position is always 0,0
  const editable = hasSelection && others.length > 0;

  const selectionKey = selectedEntries.map((r) => r.item.id).join(',');
  const clamped = clampedFor === selectionKey;
  const offset = selectionRect ? getPositionOffset(selectionRect, others) : { x: 0, y: 0 };

  const moveSelection = (dx: number, dy: number) => {
    if (!editable) return;
    moveItems(
      selectedEntries.map((r) => r.item.id),
      dx,
      dy,
    );
  };
  // A typed position moves its own axis only and returns the coordinate the selection ends up at
  const setX = (x: number): number => {
    if (!selectionRect || !editable) return 0;
    const { dx } = getMoveForPosition(selectionRect, others, x, offset.y);
    moveSelection(dx, 0);
    return selectionRect.x + dx;
  };
  const setY = (y: number): number => {
    if (!selectionRect || !editable) return 0;
    const { dy } = getMoveForPosition(selectionRect, others, offset.x, y);
    moveSelection(0, dy);
    return selectionRect.y + dy;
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

      <fieldset disabled={!editable} className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 p-0 text-caption font-medium text-fg-muted">Position (top-left)</legend>
        {/* Keyed by the selection: a half-typed value never lands on another selection */}
        <div key={selectionKey} className="grid grid-cols-2 gap-field">
          <PositionField
            label="X"
            value={offset.x}
            position={selectionRect?.x ?? 0}
            disabled={!editable}
            onCommit={setX}
            onNudge={(dx) => moveSelection(dx, 0)}
            onClamped={() => setClampedFor(selectionKey)}
          />
          <PositionField
            label="Y"
            value={offset.y}
            position={selectionRect?.y ?? 0}
            disabled={!editable}
            onCommit={setY}
            onNudge={(dy) => moveSelection(0, dy)}
            onClamped={() => setClampedFor(selectionKey)}
          />
        </div>
      </fieldset>
      {/* The line is always there, so the hint never shifts the layout */}
      <p className={`text-caption ${clamped ? 'text-warning' : 'text-fg-subtle'}`}>
        Position is measured from the top-left of the canvas
      </p>
    </section>
  );
}
