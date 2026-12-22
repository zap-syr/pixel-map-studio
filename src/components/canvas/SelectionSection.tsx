import { useMemo, useState } from 'react';
import { useCanvasLayout } from '../../hooks/useCanvasLayout';
import { getMoveForPosition, getPositionOffset } from '../../lib/canvasCalc';
import { useCanvases } from '../../store/useCanvases';
import { usePatterns } from '../../store/usePatterns';
import SidebarSectionHeader from '../SidebarSectionHeader';
import Tooltip from '../ui/Tooltip';
import PositionField from './PositionField';

/**
 * Selection section: what is selected and its Position (top-left, measured from the top-left of the canvas, as
 * in the `TL:x,y` label). With several screens the position is that of the whole selection and editing it moves
 * the group. The target is solved against the screens that are not selected, because the canvas bounds move with
 * the selection. Removing is done in the Project screens library. Always rendered (fields disabled when there is
 * nothing to edit), so the sidebar never jumps.
 */
export default function SelectionSection() {
  const { patterns } = usePatterns();
  const { moveItems } = useCanvases();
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
    <section aria-label="Selection" className="flex shrink-0 flex-col gap-2 border-t border-line px-pad py-3 short:gap-1 short:py-2">
      {/* In short windows the name joins the header line, which leaves the library one row more */}
      <div className="flex flex-col gap-2 short:flex-row short:items-center short:gap-3">
        <SidebarSectionHeader title="Selection" />

        {/* One line, also with nothing selected: the pinned part of the sidebar stays as low as possible */}
        <div className="flex min-w-0 items-baseline justify-between gap-2 short:flex-1">
          <Tooltip content={hasSelection ? title : ''} onlyWhenTruncated className="min-w-0">
            <span className={`min-w-0 truncate text-body font-medium ${hasSelection ? 'text-fg' : 'text-fg-muted'}`}>
              {hasSelection ? title : 'Nothing selected'}
            </span>
          </Tooltip>
          <p className="shrink-0 text-caption text-fg-subtle tabular">
            {selectionRect ? `${selectionRect.width} x ${selectionRect.height} px` : 'Click a screen'}
          </p>
        </div>
      </div>

      <fieldset disabled={!editable} className="m-0 min-w-0 border-0 p-0">
        <legend className={`mb-1.5 p-0 text-caption font-medium ${clamped ? 'text-warning' : 'text-fg-muted'}`}>
          Position from the top-left of the canvas
        </legend>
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
    </section>
  );
}
